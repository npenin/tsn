import { describe, it } from 'node:test';
import assert from 'node:assert';
import { isRuntimeSource } from '../shared/source-root.js';

describe('which modules are the runtime', () =>
{
    it('is the dialect files and string.ts, not the compiler sources beside them', () =>
    {
        const directory = '/repository/src/compiler/plugins/ecmascript-base/';
        assert.ok(isRuntimeSource(directory + 'value.tsn'));
        assert.ok(isRuntimeSource(directory + 'string.ts'));
        assert.ok(!isRuntimeSource(directory + 'string.operators.ts'));
        assert.ok(!isRuntimeSource(directory + 'number.ts'));
        assert.ok(!isRuntimeSource('/repository/src/cli.ts'));
    });
});
