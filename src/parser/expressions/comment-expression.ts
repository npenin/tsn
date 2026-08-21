import { BinaryOperator } from './binary-operator.js';
import type { ExpressionLite, Expressions, StrictExpressions } from './expression.js';
import { ExpressionType } from './expression-type.js';


/**
 * Represents a binary expression.
 * @template T - The type of the expressions.
 */
export class CommentExpression implements ExpressionLite
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.CommentExpression} The type of the expression.
     */
    public get type(): 'comment' { return 'comment'; }

    /**
     * Initializes a new instance of the BinaryExpression class.
     * @param {T} left - The left expression.
     * @param {BinaryOperator} operator - The binary operator.
     * @param {T} right - The right expression.
     */
    constructor(public comment: string, public isMultiline: boolean = false)
    {
    }

    public toString(): string
    {
        if (this.isMultiline)
        {
            return `/* ${this.comment} */`;
        }
        return `// ${this.comment}`;
    }
}
