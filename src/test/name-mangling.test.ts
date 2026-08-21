/**
 * Simple unit tests for name mangling algorithm
 * Tests only the core logic without full IR generation
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Name Mangling Algorithm', () =>
{
    // Test the mangling logic directly
    function mangleName(name: string, moduleSource: string): string
    {
        const safeName = moduleSource
            .replace(/\//g, '_')    // / -> _
            .replace(/\\/g, '_')    // \ -> _
            .replace(/\./g, '_')    // . -> _
            .replace(/[^a-zA-Z0-9_]/g, '_');  // other special chars
        return `${safeName}_${name}`;
    }

    describe('Basic Mangling', () =>
    {
        it('should mangle with simple module path', () =>
        {
            const result = mangleName('add', './math');
            assert.strictEqual(result, '__math_add');
        });

        it('should mangle with file extension', () =>
        {
            const result = mangleName('add', './math.ts');
            assert.strictEqual(result, '__math_ts_add');
        });

        it('should convert slashes to underscores', () =>
        {
            const result = mangleName('multiply', './utils/math.ts');
            assert.strictEqual(result, '__utils_math_ts_multiply');
        });

        it('should convert dots to underscores', () =>
        {
            const result = mangleName('divide', './calculator.ts');
            assert.strictEqual(result, '__calculator_ts_divide');
        });

        it('should handle backslashes (Windows paths)', () =>
        {
            const result = mangleName('subtract', '.\\windows\\path.ts');
            assert.strictEqual(result, '__windows_path_ts_subtract');
        });

        it('should convert hyphens to underscores', () =>
        {
            const result = mangleName('func', './my-module');
            assert.strictEqual(result, '__my_module_func');
        });

        it('should handle deeply nested paths', () =>
        {
            const result = mangleName('helper', './src/lib/utils/helpers.ts');
            assert.strictEqual(result, '__src_lib_utils_helpers_ts_helper');
        });
    });

    describe('Collision Prevention', () =>
    {
        it('should produce unique names for same function from different modules', () =>
        {
            const math = mangleName('add', './math.ts');
            const matrix = mangleName('add', './matrix.ts');

            assert.notStrictEqual(math, matrix);
            assert.strictEqual(math, '__math_ts_add');
            assert.strictEqual(matrix, '__matrix_ts_add');
        });

        it('should handle multiple functions from same module', () =>
        {
            const add = mangleName('add', './math.ts');
            const multiply = mangleName('multiply', './math.ts');
            const subtract = mangleName('subtract', './math.ts');

            assert(add.includes('__math_ts_add'));
            assert(multiply.includes('__math_ts_multiply'));
            assert(subtract.includes('__math_ts_subtract'));

            // All should have the same module prefix
            assert(add.startsWith('__math_ts_'));
            assert(multiply.startsWith('__math_ts_'));
            assert(subtract.startsWith('__math_ts_'));
        });
    });

    describe('Special Characters', () =>
    {
        it('should handle @ symbols', () =>
        {
            const result = mangleName('func', './@scope/package');
            assert.strictEqual(result, '___scope_package_func');
        });

        it('should handle spaces', () =>
        {
            const result = mangleName('func', './my module');
            assert.strictEqual(result, '__my_module_func');
        });

        it('should handle parentheses', () =>
        {
            const result = mangleName('func', './module(test)');
            assert.strictEqual(result, '__module_test__func');
        });
    });

    describe('Edge Cases', () =>
    {
        it('should handle empty module path', () =>
        {
            const result = mangleName('func', '');
            assert.strictEqual(result, '_func');
        });

        it('should handle function names with numbers', () =>
        {
            const result = mangleName('func123', './module');
            assert.strictEqual(result, '__module_func123');
        });

        it('should handle function names with underscores', () =>
        {
            const result = mangleName('my_func', './module');
            assert.strictEqual(result, '__module_my_func');
        });

        it('should produce valid LLVM identifiers', () =>
        {
            const tests = [
                './math.ts',
                './utils/helpers.ts',
                './my-module',
                './@scope/package.ts'
            ];

            for (const modulePath of tests)
            {
                const mangled = mangleName('test', modulePath);
                // LLVM identifiers can only contain [a-zA-Z0-9_]
                const isValid = /^[a-zA-Z0-9_]+$/.test(mangled);
                assert(isValid, `Mangled name "${mangled}" should be valid LLVM identifier`);
            }
        });

        it('should be deterministic', () =>
        {
            const result1 = mangleName('func', './module.ts');
            const result2 = mangleName('func', './module.ts');
            assert.strictEqual(result1, result2);
        });
    });

    describe('Real-World Scenarios', () =>
    {
        it('should handle Node.js style imports', () =>
        {
            const result = mangleName('join', './path/join.ts');
            assert.strictEqual(result, '__path_join_ts_join');
        });

        it('should handle relative parent imports', () =>
        {
            const result = mangleName('util', '../utils.ts');
            assert.strictEqual(result, '___utils_ts_util');
        });

        it('should handle scoped npm packages', () =>
        {
            const result = mangleName('func', './@company/lib.ts');
            assert.strictEqual(result, '___company_lib_ts_func');
        });
    });
});
