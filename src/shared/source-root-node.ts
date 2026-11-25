import { fileURLToPath } from 'node:url';
import { setRuntimeSourceDirectory } from './source-root.js';

/** Node entry points: the sources sit next to `dist/` (rule 10 of AGENTS.md) */
export function pinRuntimeSourceDirectory(): void
{
    setRuntimeSourceDirectory(fileURLToPath(new URL('../../src/compiler/plugins/ecmascript-base/', import.meta.url)));
}
