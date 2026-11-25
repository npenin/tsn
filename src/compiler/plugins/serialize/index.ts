import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import type { Program } from "../../../parser/statements/index.js";
import { DefaultPipelineContext, PhaseHolder, type PipelineContext, type PipelineRunResult } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";
import { NarrowKeyConstantPlugin } from "./constant.js";
import { NarrowKeyIdentifierPlugin } from "./identifier.js";
import { NarrowKeyMemberPlugin } from "./member.js";


export class ProgramSerializePlugin<TNative> extends PhaseHolder<
    TNative,
    'serialize',
    PipelineContext<'serialize'>,
    LocatedASTNode,
    Program,
    string[],
    string[],
    ExpressionLite>
    implements SerializePlugin<LocatedASTNode>
{
    /**
     *
     */
    constructor()
    {
        super('serialize');
        this.pluginOverrideRegistry.registerPlugin(new NarrowKeyConstantPlugin());
        this.pluginOverrideRegistry.registerPlugin(new NarrowKeyIdentifierPlugin());
        this.pluginOverrideRegistry.registerPlugin(new NarrowKeyMemberPlugin() as never);
    }

    readonly phaseRoot = 'serialize';

    can_serialize(expression: LocatedASTNode, context: PipelineContext<'serialize'>, composer: SerializePlugin<LocatedASTNode>, previous?: ExpressionLite | undefined): expression is LocatedASTNode
    {
        return this.can_walk(expression, context, composer, previous);
    }

    serialize(expression: LocatedASTNode, context: PipelineContext<'serialize'>, composer: SerializePlugin<LocatedASTNode>, previous?: ExpressionLite | undefined): PipelineRunResult<string[]>
    {
        if ('statementKind' in expression && expression.statementKind === 'program')
        {
            const result = [];
            for (const statement of (expression as Located & Program).statements)
            {
                const serializedStatement = this.walk(statement, context, composer, previous) as unknown as PipelineRunResult<string[]>;
                if (!serializedStatement.success)
                    return context;
                result.push(...serializedStatement.output!);
            }
            return context.pass(result);
        }

        return this.walk(expression, context, composer, previous) as unknown as PipelineRunResult<string[]>;
    }
}

export const serializer: ProgramSerializePlugin<any> = new ProgramSerializePlugin<any>();

export function narrowKeyOf(expr: ExpressionLite): string | undefined
{
    const result = serializer.serialize(expr, new DefaultPipelineContext('serialize'), serializer);
    const output = result.output;
    if (result.success && output)
        return output.join('');
    return undefined;
}