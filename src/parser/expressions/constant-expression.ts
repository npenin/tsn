import { Expression, type ExpressionLite } from './expression.js';
import { ExpressionType } from './expression-type.js';

/**
 * Represents a constant expression.
 * @template T - The type of the constant value.
 */
export class ConstantExpression<const T> extends Expression implements ExpressionLite
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.ConstantExpression} The type of the expression.
     */
    public get type(): ExpressionType.ConstantExpression { return ExpressionType.ConstantExpression; }

    /**
     * Initializes a new instance of the ConstantExpression class.
     * @param {T} value - The constant value.
     */
    constructor(public readonly value: T)
    {
        super();
    }

    public toString(): string
    {
        return this.value?.toString() ?? 'undefined';
    }
}

/**
 * Represents a constant expression.
 * @template T - The type of the constant value.
 */
export class TemplatedConstantExpression<const T> extends Expression implements ExpressionLite
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.ConstantExpression} The type of the expression.
     */
    public get type(): ExpressionType.ConstantExpression { return ExpressionType.ConstantExpression; }

    /**
     * Initializes a new instance of the ConstantExpression class.
     * @param {T} value - The constant value.
     */
    constructor(public readonly value: T)
    {
        super();
    }

    public toString(): string
    {
        return this.value?.toString() ?? 'undefined';
    }
}
