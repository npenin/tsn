import { ExpressionType, type ExpressionLite, type IdentifierExpression } from "../../../parser/expressions/index.js";
import { extendWalker, type PipelineContext } from "../../../pipeline/index.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";
import type { SerializePlugin } from "./_shared.js";


export class NarrowKeyIdentifierPlugin
    extends extendWalker<'serialize', PipelineContext<'serialize'>, LocatedASTNode, IdentifierExpression, string[], string[], Partial<Located> & ExpressionLite, SerializePlugin<LocatedASTNode>>(
        'serialize',
        (expr): expr is IdentifierExpression => 'kind' in expr && expr.kind === ExpressionType.ParameterExpression,
        (expr, context, composer) =>
        {
            return context.pass([expr.name]);
        }
    )
{ }