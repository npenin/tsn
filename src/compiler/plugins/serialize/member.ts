import { ExpressionType, type ExpressionLite, type MemberExpression } from "../../../parser/expressions/index.js";
import { augmentResults, extendWalker, type PipelineContext } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";


export class NarrowKeyMemberPlugin
    extends extendWalker<'serialize', PipelineContext<'serialize'>, LocatedASTNode, MemberExpression, string[], string[], Located & ExpressionLite, SerializePlugin<LocatedASTNode>>(
        'serialize',
        (expr): expr is MemberExpression => 'type' in expr && expr.type === 'member',
        (expr: MemberExpression, context: PipelineContext<'serialize'>, composer: SerializePlugin<LocatedASTNode>) =>
        {
            const objectKey = composer.serialize(expr.source, context, composer);
            augmentResults(context, objectKey);
            if (!objectKey.success)
                return context;

            const memberKey = composer.serialize(expr.member, context, composer);
            augmentResults(context, memberKey);
            if (!memberKey.success)
                return context;
            if (expr.member.type === ExpressionType.ParameterExpression)
                return context.pass([...objectKey.output!, expr.optional ? '?.[' : '[', ...memberKey.output!, ']']);
            return context.pass([...objectKey.output!, expr.optional ? '?.' : '.', ...memberKey.output!]);
        }
    )
{ }