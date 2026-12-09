/* eslint-disable @typescript-eslint/no-explicit-any */

import type { SourceSpan } from '../types.js';
import { type ExpressionLite } from './expression.js';


/**
 * Represents a 'new' expression used to instantiate objects or create array literals.
 * @template T - The type of the instantiated object.
 */
export class SpreadExpression<T> implements ExpressionLite
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.NewExpression} The expression type constant
     */
    public readonly type = 'spread'

    /**
     * Creates a new NewExpression instance.
     * @param {...MemberExpression<T, any, any>} init - The initialization expressions for the new instance
     */
    constructor(public source: ExpressionLite)
    {
    }

    public get loc(): SourceSpan | undefined
    {
        return this.source.loc;
    }
}
