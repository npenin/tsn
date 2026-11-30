import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../selfhost/run-program.js';

describe('lib: imports', () =>
{
    it('reads the header of a library and links it', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { sqlite3_libversion, sqlite3_libversion_number } from 'lib:sqlite3';
export function main(): i32
{
    puts(sqlite3_libversion());
    if (sqlite3_libversion_number() > (3000000 as i32))
        puts("ok");
    return 0 as i32;
}`);
        assert.match(out.trim(), /^3\.\d+\.\d+\nok$/);
    });

    it('takes the header from `with` when its name differs', () =>
    {
        const out = runProgram(`import { puts } from 'std:libc';
import { cos } from 'lib:m' with { header: 'math.h' };
export function main(): i32
{
    if (cos(0 as f64) == (1 as f64))
        puts("ok");
    return 0 as i32;
}`);
        assert.equal(out.trim(), 'ok');
    });

    it('says why a function cannot be imported', () =>
    {
        assert.throws(() => runProgram(`import { div } from 'lib:c' with { header: 'stdlib.h' };
export function main(): i32
{
    return 0 as i32;
}`), /Cannot import div from lib:c.*not supported/);
    });
});
