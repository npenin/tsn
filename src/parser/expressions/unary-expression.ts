import { Expression, type ExpressionLite, type Expressions } from './expression.js';
import { ExpressionType } from './expression-type.js';
import type { UnaryOperator } from './unary-operator.js';

/**
 * Represents a unary expression which applies an operator to a single operand.
 */
export class UnaryExpression extends Expression
{
    /**
     * Gets the type identifier for this expression.
     * @returns {ExpressionType.UnaryExpression} The expression type constant
     */
    public get type(): ExpressionType.UnaryExpression { return ExpressionType.UnaryExpression; }

    /**
     * Creates a new unary expression.
     * @param {Expression} operand - The operand value to which the operator is applied.
     * @param {UnaryOperator} operator - The unary operator being applied (dynamic string token)
     */
    constructor(
        public readonly operand: ExpressionLite,
        public readonly operator: UnaryOperator,
        public readonly prefix = true
    )
    {
        super();
    }
}
