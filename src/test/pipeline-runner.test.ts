import { describe, it } from 'node:test';
import assert from 'node:assert';
import
{
    DefaultPipelineContext,
    PluginRegistry,
    PipelineRunner,
    type PipelineContext,
    type PipelineRunResult,
} from '../pipeline/index.js';
import { CompilationTarget, ExtensionLoader, formatAnalysisError } from '../index.js';
import type { CompilationOptions } from '../compiler/index.js';

interface ProgramNode
{
    kind: 'program';
    nodes: string[];
}

class ParseCsvPlugin
{
    readonly phases = ['parse'] as const;

    readonly phaseRoot = 'parse';


    can_parse(node: unknown, _context: PipelineContext<'parse'>): boolean
    {
        return typeof node === 'string';
    }

    parse(node: unknown, context: PipelineContext<'parse'>): PipelineRunResult<ProgramNode>
    {
        return context.pass({
            kind: 'program',
            nodes: String(node)
                .split(',')
                .map(token => token.trim())
                .filter(Boolean),
        });
    }
}

class NormalizePlugin
{
    readonly phaseRoot = 'inferType';

    can_inferType(node: unknown, _context: PipelineContext<'inferType'>, _root: NormalizePlugin): boolean
    {
        return typeof node === 'object'
            && node !== null
            && 'kind' in node
            && (node as ProgramNode).kind === 'program';
    }

    inferType(node: unknown, context: PipelineContext<'inferType'>): PipelineRunResult<ProgramNode>
    {
        const program = node as ProgramNode;
        return context.pass({
            ...program,
            nodes: program.nodes.map(text => text.toUpperCase()),
        });
    }
}

class EmitJoinPlugin
{
    readonly phaseRoot = 'emit';

    can_emit(node: unknown, _context: PipelineContext<'emit'>, _root: EmitJoinPlugin): boolean
    {
        return typeof node === 'object'
            && node !== null
            && 'kind' in node
            && 'nodes' in node
            && Array.isArray((node as ProgramNode).nodes)
            && (node as ProgramNode).kind === 'program';
    }

    emit(node: unknown, context: PipelineContext<'emit'>): PipelineRunResult<string>
    {
        const program = node as ProgramNode;
        return context.pass(program.nodes.join(' | '));
    }
}

class ParseConflictPlugin
{
    readonly phaseRoot = 'parse';

    can_parse(node: unknown, _context: PipelineContext<'parse'>, _root: ParseConflictPlugin): boolean
    {
        return typeof node === 'string';
    }

    parse(node: unknown, context: PipelineContext<'parse'>): PipelineRunResult<ProgramNode>
    {
        return context.pass({
            kind: 'program',
            nodes: [String(node)],
        });
    }
}
describe('PipelineRunner', () =>
{
    it('prefers a higher-precedence plugin and keeps equal precedence ambiguous', () =>
    {
        const context = new DefaultPipelineContext('parse');
        const createPlugin = (precedence = 0) => ({
            precedence,
            can_parse: () => true,
            parse: (_input: unknown, parseContext: PipelineContext<'parse'>) => parseContext.pass('parsed'),
        });

        const fallback = createPlugin(-1);
        const specific = createPlugin();
        const registry = new PluginRegistry('parse');
        registry.registerPlugin(fallback as any);
        registry.registerPlugin(specific as any);

        const result = registry.walker('input', context as any, {} as any);

        assert.strictEqual(result.success, true);
        assert.strictEqual(result.output, specific);

        const tieRegistry = new PluginRegistry('parse');
        tieRegistry.registerPlugin(createPlugin() as any);
        tieRegistry.registerPlugin(createPlugin() as any);

        const tiedResult = tieRegistry.walker('input', context as any, {} as any);

        assert.strictEqual(tiedResult.success, false);
        assert.ok(tiedResult.diagnostics.some(diagnostic => diagnostic.message.includes('Multiple plugins matched')));
    });

    it('always executes parse first when omitted from config', async () =>
    {
        const runner = new PipelineRunner({
            phases: ['parse', 'emit'],
            loader: new ExtensionLoader(),
            target: CompilationTarget.JavaScript,
            debug: true,
            source: 'pipeline-runner-test'
        });

        runner.loader.registerPlugin(new ParseCsvPlugin() as any);
        runner.loader.registerPlugin(new EmitJoinPlugin() as any);

        const result = runner.run<string>('a, b, c', new DefaultPipelineContext('parse'));

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(Object.keys(result.executedPhases), ['parse', 'emit']);
        assert.strictEqual(result.output, 'a | b | c');
    });

    it('runs inferType then emit when configured', async () =>
    {
        const runner = new PipelineRunner({
            phases: ['parse', 'inferType', 'emit'],
            plugins: [new ParseCsvPlugin(), new NormalizePlugin(), new EmitJoinPlugin()] as any,
            target: CompilationTarget.JavaScript,
            debug: true,
            loader: new ExtensionLoader(),
            source: 'pipeline-runner-test'
        });

        const result = runner.run<string>('alpha, beta, gamma', new DefaultPipelineContext('parse'));

        assert.deepStrictEqual(Object.keys(result.executedPhases), ['parse', 'inferType', 'emit']);
        assert.strictEqual(result.output, 'ALPHA | BETA | GAMMA');
        assert.strictEqual(result.success, true);
    });

    it('fails when no plugin is registered for a configured phase', async () =>
    {
        const runner = new PipelineRunner({
            phases: ['parse', 'emit'],
            plugins: [new ParseCsvPlugin()] as any,
            target: CompilationTarget.JavaScript,
            debug: true,
            loader: new ExtensionLoader(),
            source: 'pipeline-runner-test'
        });

        const result = runner.run('x, y', new DefaultPipelineContext('parse'));

        assert.strictEqual(result.success, false);
        assert.deepStrictEqual(Object.keys(result.executedPhases), ['parse']);
        assert.ok(result.diagnostics.some(d => d.level === 'error' && d.phase === 'emit'));
    });

    it('fails when two plugins can handle the same input in a phase', async () =>
    {
        const runner = new PipelineRunner({
            phases: ['parse', 'emit'],
            plugins: [new ParseCsvPlugin(), new ParseConflictPlugin(), new EmitJoinPlugin()] as any,
            target: CompilationTarget.JavaScript,
            debug: true,
            loader: new ExtensionLoader(),
            source: 'pipeline-runner-test'

        });

        const result = runner.run('x, y', new DefaultPipelineContext('parse'));

        assert.strictEqual(result.success, false, result.diagnostics.map(x => formatAnalysisError(x)).join('\n'));
        assert.deepStrictEqual(Object.keys(result.executedPhases), []);
        assert.ok(result.diagnostics.some(d => d.level === 'error' && d.phase === 'parse' && d.message.includes('Multiple root plugins registered')));
    });

    it('delegates canHandle/handle to can_<phase>/<phase> via PhaseWalkerBase', async () =>
    {
        const plugin = new NormalizePlugin();
        const context = new DefaultPipelineContext('inferType') as PipelineContext<'inferType'>;
        const node: ProgramNode = { kind: 'program', nodes: ['one'] };

        assert.strictEqual(plugin.can_inferType(node, context, plugin), true);
        const output = plugin.inferType(node, context);
        assert.strictEqual(output.success, true);
        assert.deepStrictEqual(output.output, { kind: 'program', nodes: ['ONE'] });
    });
});
