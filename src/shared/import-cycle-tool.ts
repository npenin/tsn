import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

export interface ImportGraphNode
{
    filePath: string;
    importPath: string;
    children: ImportGraphNode[];
    isCycle: boolean;
}

export interface ImportCycleReport
{
    root: string;
    graph: Map<string, ImportGraphNode>;
    cycles: string[][];
    cycleNodes: Set<string>;
}

function toPosix(filePath: string): string
{
    return filePath.split(path.sep).join('/');
}

function normalizePath(filePath: string): string
{
    return path.resolve(filePath);
}

function resolveModulePath(fromFile: string, importSpec: string): string
{
    const baseDir = path.dirname(fromFile);
    const candidate = path.resolve(baseDir, importSpec);
    const extensions = ['.tsn', '.ts', '.js', '.lang', '.mts', '.cts'];

    if (fsSync.existsSync(candidate))
    {
        return candidate;
    }

    const candidates = path.extname(candidate)
        ? [candidate, ...extensions.map(extension => candidate.replace(new RegExp(`${path.extname(candidate)}$`), extension))]
        : [...extensions.map(extension => `${candidate}${extension}`), candidate];

    for (const entry of candidates)
    {
        if (fsSync.existsSync(entry))
        {
            return entry;
        }
    }

    return candidate;
}

function collectImportSpecifiers(source: string): string[]
{
    const pattern = /import\s+(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/g;
    const specifiers: string[] = [];
    let found = pattern.exec(source);
    while (found)
    {
        const specifier = found[1] ?? '';
        if (specifier)
            specifiers.push(specifier);
        found = pattern.exec(source);
    }
    return specifiers;
}

function canonicalCycle(cycle: string[]): string[]
{
    const nodes = cycle.slice(0, -1);
    const rotations = nodes.map((_, index) => [...nodes.slice(index), ...nodes.slice(0, index)]);
    const normalized = rotations.map(rotation => [...rotation, rotation[0]!]);

    return normalized.reduce((best, candidate) =>
        candidate.join(' -> ') < best.join(' -> ') ? candidate : best,
        normalized[0] ?? []
    );
}

function dedupeCycles(cycles: string[][]): string[][]
{
    const seen = new Set<string>();
    const unique: string[][] = [];

    for (const cycle of cycles)
    {
        const canonical = canonicalCycle(cycle);
        const key = canonical.join(' -> ');
        if (!seen.has(key))
        {
            seen.add(key);
            unique.push(canonical);
        }
    }

    return unique;
}

export async function buildImportGraph(entryFile: string): Promise<ImportCycleReport>
{
    const root = normalizePath(entryFile);
    const graph = new Map<string, ImportGraphNode>();
    const cycles: string[][] = [];
    const cycleNodes = new Set<string>();
    const visiting = new Set<string>();
    const visited = new Set<string>();

    async function visit(node: string, stack: string[]): Promise<void>
    {
        const resolvedNode = normalizePath(node);

        if (visiting.has(resolvedNode))
        {
            const start = stack.indexOf(resolvedNode);
            if (start >= 0)
            {
                const cycle = [...stack.slice(start), resolvedNode];
                cycles.push(cycle);
                for (const cycleNode of cycle.slice(0, -1))
                {
                    cycleNodes.add(normalizePath(cycleNode));
                }
            }
            return;
        }

        if (visited.has(resolvedNode))
        {
            return;
        }

        visited.add(resolvedNode);
        visiting.add(resolvedNode);

        const source = await fs.readFile(resolvedNode, 'utf8').catch(() => '');
        const importSpecifiers = collectImportSpecifiers(source);
        const children = importSpecifiers
            .map(importSpec => resolveModulePath(resolvedNode, importSpec))
            .filter(Boolean)
            .map(candidate => normalizePath(candidate));

        const currentNode = graph.get(resolvedNode) ?? {
            filePath: resolvedNode,
            importPath: path.relative(path.dirname(root), resolvedNode) || path.basename(resolvedNode),
            children: [],
            isCycle: false,
        };

        currentNode.importPath = path.relative(path.dirname(root), resolvedNode) || path.basename(resolvedNode);
        currentNode.isCycle = false;
        graph.set(resolvedNode, currentNode);

        for (const child of children)
        {
            const childNode = graph.get(child) ?? {
                filePath: child,
                importPath: path.relative(path.dirname(root), child) || path.basename(child),
                children: [],
                isCycle: false,
            };

            graph.set(child, childNode);

            if (!currentNode.children.includes(childNode))
            {
                currentNode.children.push(childNode);
            }

            await visit(child, [...stack, resolvedNode]);
        }

        visiting.delete(resolvedNode);
    }

    await visit(root, []);

    const uniqueCycles = dedupeCycles(cycles);

    for (const cycle of uniqueCycles)
    {
        for (const node of cycle.slice(0, -1))
        {
            cycleNodes.add(normalizePath(node));
        }
    }

    for (const [filePath, node] of graph)
    {
        node.isCycle = cycleNodes.has(filePath);
    }

    return {
        root,
        graph,
        cycles: uniqueCycles,
        cycleNodes,
    };
}

export function renderImportTree(report: ImportCycleReport): string
{
    const lines: string[] = [];
    const rootDir = path.dirname(report.root);
    const rootLabel = path.relative(rootDir, report.root) || path.basename(report.root);

    lines.push(`${rootLabel}${report.cycleNodes.has(report.root) ? ' ❌' : ''}`);

    function renderNode(node: ImportGraphNode, indent = '  ', seen = new Set<string>()): void
    {
        const key = normalizePath(node.filePath);
        if (seen.has(key))
        {
            return;
        }

        seen.add(key);
        const label = path.relative(rootDir, node.filePath) || path.basename(node.filePath);
        lines.push(`${indent}${label}${node.isCycle ? ' ❌' : ''}`);

        for (const child of node.children)
        {
            renderNode(child, `${indent}  `, seen);
        }
    }

    for (const child of report.graph.get(report.root)?.children ?? [])
    {
        renderNode(child, '  ');
    }

    if (report.cycles.length > 0)
    {
        lines.push('', 'Detected cycles:', ...report.cycles.map(cycle => `  - ${cycle.map(item => path.relative(path.dirname(report.root), item) || path.basename(item)).join(' -> ')} ❌`));
    }

    return lines.join('\n');
}
