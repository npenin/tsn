import { Expression, type ExpressionLite, type StrictExpressions } from './expression.js';
import { ExpressionType } from './expression-type.js';

/**
 * Represents an assignment expression.
 * @template T - The type of the expressions.
 */
export class AssignmentExpression<T extends ExpressionLite = StrictExpressions> extends Expression
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.AssignmentExpression} The type of the expression.
     */
    public get type(): ExpressionType.AssignmentExpression { return ExpressionType.AssignmentExpression; }

    /**
     * Initializes a new instance of the AssignExpression class.
     * @param {T} left - The left expression.
     * @param {T} right - The right expression.
     */
    constructor(public readonly left: T, public readonly right: T)
    {
        super();
    }
}
