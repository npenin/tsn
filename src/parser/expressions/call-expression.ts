import { Expression, type TypedExpression, type Expressions, type StrictExpressions } from './expression.js';
import { ExpressionType } from './expression-type.js';

/**
 * Represents a call expression.
 * @template T
 * @template TMethod
 * @extends {Expression}
 */
export class CallExpression<T, TMethod extends keyof T> extends Expression
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.CallExpression} The type of the expression.
     */
    public get type(): ExpressionType.CallExpression { return ExpressionType.CallExpression; }
    public readonly arguments: Expressions[];
    /** explicit type arguments: `f<string>(x)`, `new Map<string, number>()` */
    public typeArgs?: unknown[] | undefined;
    /** `a.m?.(x)`: the method itself must be present (for `a?.m(x)` only the receiver is tested) */
    public optionalCallee?: boolean | undefined;

    /**
     * Creates an instance of CallExpression.
     * @param {TypedExpression<T>} source - The source expression.
     * @param {TypedExpression<TMethod>} method - The method expression.
     * @param {StrictExpressions[]} args - The arguments of the call expression.
     */
    constructor(public source: TypedExpression<T>, public method: TypedExpression<TMethod>, args: StrictExpressions[], public optional: boolean)
    {
        super();
        this.arguments = args;
    }
}
