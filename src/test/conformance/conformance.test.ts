import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, type ConformanceCase, type Failure } from './cases.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

interface Execution
{
    ok: boolean;
    stdout: string;
    log: string;
}

function execute(command: string, args: string[], cwd: string, timeout: number): Promise<Execution>
{
    // no colors, whatever the caller's terminal asks for: Node's output is the reference
    const env = { ...process.env, FORCE_COLOR: '0' };
    return new Promise(resolve => execFile(command, args, { cwd, env, timeout, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
        (error, stdout, stderr) => resolve({ ok: !error, stdout, log: `${stdout}\n${stderr}\n${error?.message ?? ''}` })));
}

interface Result
{
    outcome: 'pass' | Failure;
    detail: string;
    /** what `--check-values` reported, however the case ends */
    mixes?: string[];
}

async function run(test: ConformanceCase): Promise<Result>
{
    // inside the repository, so the CLI resolves it like any other program; it writes its .ll / .o files here
    const dir = fs.mkdtempSync(path.join(repoRoot, 'tmp-conformance-'));
    try
    {
        const program = `${test.decls ?? ''}\nexport function main(): i32\n{\n${test.main}\nreturn 0 as i32;\n}\n`;
        const source = path.join(dir, 'main.tsn');
        const reference = path.join(dir, 'reference.ts');
        const executable = path.join(dir, 'program');
        fs.writeFileSync(source, program);
        fs.writeFileSync(reference, `${program}main();\n`);

        const node = await execute(process.execPath, ['--experimental-transform-types', reference], dir, 60_000);
        assert.ok(node.ok, `invalid case, Node rejects it:\n${node.log}`);

        const build = await execute(process.execPath, [path.join(repoRoot, 'dist/cli.js'), source, '--arch', process.arch, '-o', executable,
            '--check-values', '-c', path.join(repoRoot, 'compiler.config.json')], dir, 300_000);
        const mixes = build.stdout.split('\n').filter(line => line.startsWith('JSValue mix'));
        if (!build.ok || !fs.existsSync(executable))
            return { outcome: 'compile-error', detail: build.log.slice(-3000), mixes };

        const native = await execute(executable, [], dir, 60_000);
        if (!native.ok)
            return { outcome: 'crash', detail: native.log.slice(-3000), mixes };
        if (native.stdout !== node.stdout)
            return { outcome: 'wrong-output', detail: `expected ${JSON.stringify(node.stdout)}, got ${JSON.stringify(native.stdout)}`, mixes };
        return { outcome: 'pass', detail: '', mixes };
    }
    finally
    {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

describe('ECMAScript conformance', () =>
{
    const score: Record<string, { passed: number; total: number }> = {};

    for (const [area, tests] of Object.entries(cases))
    {
        describe(area, { concurrency: 4 }, () =>
        {
            for (const test of tests)
            {
                it(test.name, async context =>
                {
                    const result = await run(test);
                    const counts = score[area] ??= { passed: 0, total: 0 };
                    counts.total++;
                    if (result.outcome === 'pass')
                        counts.passed++;

                    const expected = test.known ?? 'pass';
                    assert.equal(result.outcome, expected, result.outcome === 'pass'
                        ? `now passes: delete its \`known\` in cases.ts`
                        : `${result.outcome} (expected ${expected})\n${result.detail}`);
                    assert.deepEqual(result.mixes, [], 'a JSValue is used as a ptr, or the reverse, without a conversion');
                    // only reached when the case failed the way it is known to: reported, but not counted as a pass
                    if (test.known)
                        context.todo(`known ${test.known}`);
                });
            }
        });
    }

    after(() =>
    {
        const all = Object.values(score);
        const sum = (key: 'passed' | 'total') => all.reduce((total, counts) => total + counts[key], 0);
        const lines = Object.entries(score).map(([area, counts]) => `  ${area}: ${counts.passed}/${counts.total}`);
        console.log(`ECMAScript conformance: ${sum('passed')}/${sum('total')} cases match Node\n${lines.join('\n')}`);
    });
});
