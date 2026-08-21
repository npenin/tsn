import { Expression } from './expression.js';
import { ExpressionType } from './expression-type.js';


/**
 * Represents a function parameter in an expression.
 * @template T - The type of the parameter value.
 */
export class ParameterExpression<T> extends Expression
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.ParameterExpression} The expression type constant
     */
    public get type(): ExpressionType.ParameterExpression { return ExpressionType.ParameterExpression; }

    /**
     * The name/identifier of the parameter.
     */
    public readonly name: string;

    /**
     * Creates a new ParameterExpression instance.
     * @param {string} [name=''] - The parameter's identifier name
     */
    constructor(name: string = '')
    {
        super();
        this.name = name;
    }

    toString(): string
    {
        return this.name;
    }
}
