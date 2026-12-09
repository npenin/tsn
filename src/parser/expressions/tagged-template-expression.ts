import { Expression, type ExpressionLite } from './expression.js';
import { ExpressionType } from './expression-type.js';

export class TaggedTemplateExpression extends Expression
{
    public get type(): ExpressionType.TaggedTemplateExpression { return ExpressionType.TaggedTemplateExpression; }

    /** `raw` is the template text between the backticks, escapes untouched (what `String.raw` receives) */
    constructor(public readonly tag: ExpressionLite, public readonly template: ExpressionLite, public readonly raw?: string)
    {
        super();
    }
}