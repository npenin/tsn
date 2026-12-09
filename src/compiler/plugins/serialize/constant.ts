import { type ConstantExpression, ExpressionType, type ExpressionLite } from "../../../parser/expressions/index.js";
import { extendWalker, type PipelineContext } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";


export class NarrowKeyConstantPlugin
    extends extendWalker<'serialize', PipelineContext<'serialize'>, LocatedASTNode, ConstantExpression<any>, string[], string[], ExpressionLite, SerializePlugin<LocatedASTNode>>(
        'serialize',
        (expr): expr is ConstantExpression<any> => 'type' in expr && expr.type === ExpressionType.ConstantExpression,
        (expr: ConstantExpression<any>, context: PipelineContext<'serialize'>, composer: SerializePlugin<LocatedASTNode>) =>
        {
            return context.pass([expr.value?.toString()]);
        }
    )
{ }