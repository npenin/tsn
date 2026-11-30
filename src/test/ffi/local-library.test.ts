import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runProgram } from '../selfhost/run-program.js';

const hasCargo = spawnSync('cargo', ['--version']).status === 0;

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffi-local-')); });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const program = (from: string) => `import { puts } from 'std:libc';
import { twice } from '${from}' with { header: 'twice.h' };
export function main(): i32
{
    if (twice(21 as i32) == (42 as i32))
        puts("ok");
    return 0 as i32;
}`;

describe('local libraries', () =>
{
    it('links an object file imported by path', () =>
    {
        fs.writeFileSync(path.join(dir, 'twice.h'), 'int twice(int n);\n');
        fs.writeFileSync(path.join(dir, 'twice.c'), 'int twice(int n) { return 2 * n; }\n');
        assert.equal(spawnSync('clang', ['-c', 'twice.c', '-o', 'twice.o'], { cwd: dir }).status, 0);
        assert.equal(runProgram(program(path.join(dir, 'twice.o'))).trim(), 'ok');
    });

    it('builds and links a Rust crate', { skip: !hasCargo }, () =>
    {
        const crate = path.join(dir, 'crate');
        fs.mkdirSync(path.join(crate, 'src'), { recursive: true });
        fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "twice"\nversion = "0.1.0"\nedition = "2021"\n\n[lib]\ncrate-type = ["staticlib"]\n\n[workspace]\n');
        fs.writeFileSync(path.join(crate, 'src/lib.rs'), '#[no_mangle]\npub extern "C" fn twice(n: i32) -> i32 {\n    println!("from rust");\n    2 * n\n}\n');
        fs.writeFileSync(path.join(crate, 'twice.h'), '#include <stdint.h>\nint32_t twice(int32_t n);\n');
        assert.equal(runProgram(program(path.join(crate, 'Cargo.toml'))).trim(), 'from rust\nok');
    });
});
