import { Expression, type ExpressionLite } from './expression.js';
import { ExpressionType } from './expression-type.js';

export class TaggedTemplateExpression extends Expression
{
    public get type(): ExpressionType.TaggedTemplateExpression { return ExpressionType.TaggedTemplateExpression; }

    constructor(public readonly tag: ExpressionLite, public readonly template: ExpressionLite)
    {
        super();
    }
}