/* eslint-disable @typescript-eslint/no-explicit-any */

import { Expression } from './expression.js';
import { ExpressionType } from './expression-type.js';
import type { CallExpression } from './call-expression.js';

/**
 * Represents an instantiation expression (constructor call).
 * This is a wrapper around a CallExpression that specifically represents
 * object instantiation using the `new` keyword.
 * 
 * Syntax: new ClassName(args)
 * 
 * @template T - The type of the instantiated object.
 */
export class InstantiateExpression extends Expression
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.Instantiate} The expression type constant
     */
    public get type(): ExpressionType.Instantiate { return ExpressionType.Instantiate; }

    /**
     * Creates a new InstantiateExpression instance.
     * @param {CallExpression<any, any>} callExpression - The constructor call wrapped by this instantiation
     */
    constructor(public readonly callExpression: CallExpression<any, any>)
    {
        super();
    }
}
