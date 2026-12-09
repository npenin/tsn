import { ExpressionType, type ExpressionLite, type IdentifierExpression } from "../../../parser/expressions/index.js";
import { extendWalker, type PipelineContext } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";


export class NarrowKeyIdentifierPlugin
    extends extendWalker<'serialize', PipelineContext<'serialize'>, LocatedASTNode, IdentifierExpression, string[], string[], ExpressionLite, SerializePlugin<LocatedASTNode>>(
        'serialize',
        (expr): expr is IdentifierExpression => 'type' in expr && expr.type === ExpressionType.ParameterExpression,
        (expr: IdentifierExpression, context: PipelineContext<'serialize'>, composer: SerializePlugin<LocatedASTNode>) =>
        {
            return context.pass([expr.name]);
        }
    )
{ }