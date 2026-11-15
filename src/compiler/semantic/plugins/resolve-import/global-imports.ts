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
    for (const { name, from, when } of implicitImportList())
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
        const seen = new Set<object>();
        const scan = (value: unknown): void =>
        {
            if (used || typeof value !== 'object' || value === null || seen.has(value))
                return;
            seen.add(value);
            const candidate = value as { type?: string; name?: unknown };
            if (candidate.type === 'param' && candidate.name === name)
                used = true;
            for (const child of Array.isArray(value) ? value : Object.values(value))
                scan(child);
        };
        for (const statement of program.statements)
            if (statement.statementKind !== 'import-declaration')
                scan(statement);
        if (used)
            program.statements.unshift({ statementKind: 'import-declaration', from, imports: [{ name }] } as never);
    }
}
