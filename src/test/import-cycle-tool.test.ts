import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildImportGraph, renderImportTree } from '../shared/import-cycle-tool.js';

describe('import-cycle-tool', () =>
{
    it('detects cycles and marks them in the rendered tree', async () =>
    {
        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compiler-import-cycle-'));

        await fs.writeFile(path.join(tempDir, 'a.ts'), "import './b.js';\n");
        await fs.writeFile(path.join(tempDir, 'b.ts'), "import './c.js';\n");
        await fs.writeFile(path.join(tempDir, 'c.ts'), "import './a.js';\n");

        const graph = await buildImportGraph(path.join(tempDir, 'a.ts'));

        assert.ok(graph.cycles.length > 0);
        assert.deepStrictEqual(graph.cycles[0]?.map((item: string) => item.replace(tempDir + path.sep, '')), ['a.ts', 'b.ts', 'c.ts', 'a.ts']);

        const tree = renderImportTree(graph);
        assert.match(tree, /a\.ts/);
        assert.match(tree, /❌/);
    });

    it('renders a simple dependency tree without cycles', async () =>
    {
        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compiler-import-tree-'));

        await fs.writeFile(path.join(tempDir, 'root.ts'), "import './leaf.js';\n");
        await fs.writeFile(path.join(tempDir, 'leaf.ts'), 'const x = 1;\n');

        const graph = await buildImportGraph(path.join(tempDir, 'root.ts'));
        const tree = renderImportTree(graph);

        assert.match(tree, /root\.ts/);
        assert.match(tree, /leaf\.ts/);
        assert.doesNotMatch(tree, /❌/);
    });
});
