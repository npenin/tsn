import { Expression, type TypedExpression } from './expression.js';
import { ExpressionType } from './expression-type.js';

/**
 * Represents a member expression, which accesses a property of an object.
 * @template T - The type of the source object expression.
 * @template TMember - The type of the member name (a key of T).
 * @template U - The type of the member value (T[TMember]).
 */
export class MemberExpression<T = any, TMember extends keyof T = any, U extends T[TMember] = any> extends Expression
{
    /**
     * Gets the type identifier for this expression.
     * @returns {ExpressionType.MemberExpression} The expression type constant
     */
    public get type(): ExpressionType.MemberExpression { return ExpressionType.MemberExpression; }

    /**
     * Initializes a new instance of the MemberExpression class.
     * @param {TypedExpression<T>} source - The source expression.
     * @param {TypedExpression<TMember>} member - The member expression.
     * @param {boolean} optional - Indicates whether the member is optional.
     */
    constructor(public readonly source: TypedExpression<T>, public readonly member: TypedExpression<TMember>, public optional: boolean, public readonly computed = false)
    {
        super();
    }

    public toString(): string
    {
        if (this.source)
            return this.source.toString() + '.' + this.member.toString();
        return this.member.toString();
    }
}
