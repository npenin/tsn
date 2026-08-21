/**
 * Class member type definitions.
 * Defines all the types used by class members: properties, methods, constructors, and accessors.
 */

import type { Expression, ExpressionLite } from '../expressions/expression.js';
import type { BlockStatement, FunctionDeclaration, ParameterDeclaration, Statement } from './index.js';
import type { TypeExpression } from '../types.js';
import type { Type } from '../../compiler/semantic/plugins/type-inference/_types.js';

/**
 * Visibility modifiers for class members.
 */
export type MemberVisibility = 'public' | 'private' | 'protected';

/**
 * Class property member.
 */
export interface ClassProperty<TType> extends Statement
{
    readonly statementKind: 'class-property';
    readonly name: string;
    type?: TType;
    readonly visibility: MemberVisibility;
    readonly static: boolean;
    readonly readonly: boolean;
    initializer?: ExpressionLite;
}

/**
 * Class method member.
 */
export interface ClassMethod<TType> extends Omit<FunctionDeclaration<TType>, 'exported'>
{
    readonly visibility: MemberVisibility;
    readonly static: boolean;
}

/**
 * Class accessor (getter or setter).
 */
export interface ClassAccessor<TType> extends Statement
{
    readonly statementKind: 'class-accessor';
    readonly kind: 'get' | 'set';
    readonly name: string;
    readonly type: TType;
    readonly visibility: MemberVisibility;
    readonly static: boolean;
    readonly body: BlockStatement;
}

/**
 * Union type for all class members.
 */
export type ClassMember<TType> =
    | ClassProperty<TType>
    | ClassMethod<TType>
    | ClassAccessor<TType>
