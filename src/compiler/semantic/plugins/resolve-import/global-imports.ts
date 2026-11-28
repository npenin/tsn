import type { Located } from '../../../../shared/extensions.js';
import { implicitImportList } from '../../../runtime-classes.js';
import type { Program } from '../../../../parser/statements/index.js';

/**
 * Implicit imports (runtime-classes.ts: host globals that are really modules, the array class): a program that mentions
 * `name` (or every program, for `always`) without declaring or importing it gets `import { name } from '<module>'` prepended. Runs in the resolveImport phase, so inference sees the import.
 */

export function injectHostGlobalImports(program: Located & Program, sourcePath: string | undefined, runtimeDirectory: string, inModuleGraph = true): void
{
    // runtime sources are compiled as part of the language; only user code and host shims use host globals
    if (sourcePath?.startsWith(runtimeDirectory) && !/\/node-[a-z]+\.tsn$/.test(sourcePath))
        return;
    for (const { name, exportName, from, when, triggeredBy } of implicitImportList())
    {
        const declared = program.statements.some(statement => statement.statementKind === 'import-declaration'
            && (statement as { imports?: { name: string; alias?: string }[] }).imports?.some(item => (item.alias ?? item.name) === name));
        if (declared || sourcePath === from || sourcePath?.endsWith(`/${from.replace('node:', 'node-')}.tsn`))
            continue;
        // an `always` import needs a module graph: a snippet compiled from memory has no file to resolve it from
        if (when === 'always')
        {
            if (!sourcePath || !inModuleGraph)
                continue;
            program.statements.unshift({ statementKind: 'import-declaration', from, imports: [{ name }] } as never);
            continue;
        }
        let used = false;
        const renamed: { name?: unknown }[] = [];
        const seen = new Set<object>();
        const scan = (value: unknown): void =>
        {
            if (typeof value !== 'object' || value === null || seen.has(value))
                return;
            seen.add(value);
            const candidate = value as { type?: string; kind?: string; name?: unknown };
            if (candidate.type === 'param' && candidate.name === name || triggeredBy?.(candidate))
                used = true;
            // `WeakMap` is the runtime `Map`: every mention (value or type) is renamed
            if (exportName && candidate.name === name && (candidate.type === 'param' || candidate.kind === 'typeRef'))
                renamed.push(candidate);
            if (Array.isArray(value))
                for (const child of value as unknown[])
                    scan(child);
            else
                for (const child of Object.values(value))
                    scan(child);
        };
        for (const statement of program.statements)
            if (statement.statementKind !== 'import-declaration')
                scan(statement);
        if (used)
        {
            for (const node of renamed)
                node.name = exportName;
            // the runtime class itself is pulled in by the string-usage phase (`new Map` / `new Set`)
            if (exportName)
                continue;
            program.statements.unshift({ statementKind: 'import-declaration', from, imports: [{ name }] } as never);
        }
    }
}
