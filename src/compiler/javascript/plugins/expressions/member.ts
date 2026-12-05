import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { MemberExpression } from '../../../../parser/expressions/member-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType, literalPropertyName, propertyAccess } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class MemberExpressionPlugin extends JavaScriptExpressionPlugin<MemberExpression>
{
    matches(node: LocatedASTNode): node is MemberExpression
    {
        return node instanceof MemberExpression || hasExpressionType(node, ExpressionType.MemberExpression);
    }

    emit(node: MemberExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const memberExpression = node;
        const memberValue = memberExpression.member && typeof memberExpression.member === 'object' && 'value' in memberExpression.member
            ? memberExpression.member.value
            : undefined;
        const computed = memberExpression.computed || typeof memberValue !== 'string';
        if (memberExpression.source && computed)
            return context.pass(propertyAccess(root, context, memberExpression.source, memberExpression.member, memberExpression.optional, true));
        return context.pass(memberExpression.source
            ? propertyAccess(root, context, memberExpression.source, memberExpression.member, memberExpression.optional, false)
            : literalPropertyName(memberExpression.member) ?? root.expression(memberExpression.member, context));
    }
}
