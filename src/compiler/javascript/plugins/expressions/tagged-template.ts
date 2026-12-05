import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { TaggedTemplateExpression } from '../../../../parser/expressions/tagged-template-expression.js';
import { JavaScriptExpressionPlugin } from '../../emit-plugin.js';
import { hasExpressionType } from '../../syntax.js';
import type { LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class TaggedTemplateExpressionPlugin extends JavaScriptExpressionPlugin<TaggedTemplateExpression>
{
    matches(node: LocatedASTNode): node is TaggedTemplateExpression
    {
        return node instanceof TaggedTemplateExpression || hasExpressionType(node, ExpressionType.TaggedTemplateExpression);
    }

    emit(node: TaggedTemplateExpression, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const template = node;
        const tagless = template.tag && typeof template.tag === 'object' && 'value' in template.tag && template.tag.value === '';
        const tag = tagless
            ? ''
            : `${root.expression(template.tag, context)}`;
        return context.pass(`${tag}\`${template.raw ?? root.expression(template.template, context)}\``);
    }
}
