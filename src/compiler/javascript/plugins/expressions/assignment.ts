import { AssignmentExpression } from '../../../../parser/expressions/assignment-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class AssignmentExpressionPlugin extends JavaScriptExpressionPlugin<AssignmentExpression>
{
    matches(node: LocatedASTNode): node is AssignmentExpression
    {
        return node instanceof AssignmentExpression || hasExpressionType(node, ExpressionType.AssignmentExpression);
    }

    emit(node: AssignmentExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const assignment = node;
        return context.pass(`${root.expression(assignment.left, context)} = ${root.expression(assignment.right, context)}`);
    }
}
