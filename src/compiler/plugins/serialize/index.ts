import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import { ExpressionType } from "../../../parser/expressions/expression-type.js";
import type { Program } from "../../../parser/statements/index.js";
import { DefaultPipelineContext, PhaseHolder, type PipelineContext, type PipelineRunResult } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";
import { NarrowKeyConstantPlugin } from "./constant.js";
import { NarrowKeyIdentifierPlugin } from "./identifier.js";

export class ProgramSerializePlugin<TNative> extends PhaseHolder<
    TNative,
    'serialize',
    PipelineContext<'serialize'>,
    LocatedASTNode,
    Program,
    string[],
    string[],
    Partial<Located> & ExpressionLite>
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

export const serializer = new ProgramSerializePlugin();

export function narrowKeyOf(expr: ExpressionLite)
{
    const result = serializer.serialize(expr, new DefaultPipelineContext('serialize'), serializer);
    if (result.success)
        return result.output?.join('');
    return undefined;
}

/**
 * Restricts narrowing keys to bare identifiers only (option b from design doc).
 * Member chains (x.y.z) are deliberately NOT supported for narrowing to avoid
 * the complexity of invalidation on assignment to prefixes. This is a
 * conservative, sound-by-construction choice that matches what several
 * real type checkers do.
 */
export function isNarrowableExpression(expr: ExpressionLite): boolean
{
    // Only bare identifiers (ParameterExpression) and constants are narrowable
    // MemberExpression, BinaryExpression, etc. are explicitly excluded
    return expr.type === ExpressionType.ParameterExpression ||
           expr.type === ExpressionType.ConstantExpression;
}
