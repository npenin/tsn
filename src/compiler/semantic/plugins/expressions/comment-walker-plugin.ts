import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import type { CommentExpression } from "../../../../parser/expressions/comment-expression.js";
import type { ExpressionLite } from "../../../../parser/expressions/expression.js";
import type { Statement } from "../../../../parser/statements/index.js";
import type { PluginType } from "../../../../shared/plugin.js";

export class CommentWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, CommentExpression>
{
    phases: readonly ["walker", ...PluginType[]] = ['walker'];
    can_walk(expression: ExpressionLite | Statement): expression is CommentExpression
    {
        return 'type' in expression && expression.type === 'comment';
    }
    walk(expression: CommentExpression, context: PipelineContext<any>): PipelineRunResult<any>
    {
        // Comments don't affect semantics, so we can ignore them in the walker
        return context;
    }

}