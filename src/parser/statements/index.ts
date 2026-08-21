
/**
 * Base interface for all statements.
 */

import type { Located } from "../../shared/extensions.js";
import type { ExpressionLite } from "../expressions/expression.js";
import type { TypeExpression, SourceSpan } from "../types.js";
export type { ClassProperty, ClassMethod, ClassAccessor } from "./class-member-types.js";

/**
 * Base statement interface - all statements must support the visitor pattern.
 * Each statement has an accept method that takes a visitor and context for code generation.
 */
export interface Statement
{
    readonly statementKind: string;
    // readonly span?: SourceSpan;
}

export type Statements =
    VariableDeclaration<string> |
    IfStatement |
    WhileStatement |
    ForStatement |
    SwitchStatement |
    ReturnStatement |
    BreakStatement |
    ContinueStatement |
    BlockStatement |
    ExpressionStatement
    ;

/**
 * Visitor interface for statements during code generation.
 * Generator-agnostic: specific generators will provide their own implementations.
 */
export interface IStatementVisitor<TOutput>
{
    visitVariableDeclaration<TType>(stmt: VariableDeclaration<TType>, context: any): TOutput;
    visitIfStatement(stmt: IfStatement, context: any): TOutput;
    visitWhileStatement(stmt: WhileStatement, context: any): TOutput;
    visitForStatement(stmt: ForStatement, context: any): TOutput;
    visitSwitchStatement(stmt: SwitchStatement, context: any): TOutput;
    visitReturnStatement(stmt: ReturnStatement, context: any): TOutput;
    visitBreakStatement(stmt: BreakStatement, context: any): TOutput;
    visitContinueStatement(stmt: ContinueStatement, context: any): TOutput;
    visitBlockStatement(stmt: BlockStatement, context: any): TOutput;
    visitExpressionStatement(stmt: ExpressionStatement, context: any): TOutput;
    visitFunctionDeclaration<TType>(stmt: FunctionDeclaration<TType>, context: any): TOutput;
}

export interface VariableDeclaration<TType> extends Statement
{
    readonly statementKind: 'variable-declaration';
    readonly name: string;
    readonly mutable: boolean;
    readonly declaredType: TType | undefined;
    initializer: (ExpressionLite) | undefined;
    readonly exported: boolean;
}

export interface IfStatement extends Statement
{
    readonly statementKind: 'if';
    condition: (ExpressionLite);
    thenBranch: (Statement);
    elseBranch?: (Statement) | undefined;
}

export interface WhileStatement extends Statement
{
    readonly statementKind: 'while';
    readonly condition: (ExpressionLite);
    readonly body: (Statement);
}

/**
 * Traditional for loop: for (init; condition; increment) { ... }
 */
export interface TraditionalForStatement extends Statement
{
    readonly statementKind: 'for';
    readonly loopType: 'traditional';
    initializer: (Statement) | undefined;
    condition: (ExpressionLite) | undefined;
    increment: (ExpressionLite) | undefined;
    body: (Statement);
}

/**
 * For-in loop: for (const key in object) { ... }
 */
export interface ForInStatement extends Statement
{
    readonly statementKind: 'for';
    readonly loopType: 'for-in';
    readonly variable: string;
    object: (ExpressionLite);
    body: (Statement);
}

/**
 * For-of loop: for (const item of array) { ... }
 */
export interface ForOfStatement extends Statement
{
    readonly statementKind: 'for';
    readonly loopType: 'for-of';
    readonly variable: string;
    iterable: (ExpressionLite);
    body: (Statement);
}

/**
 * Union type for all for loop variants
 */
export type ForStatement = TraditionalForStatement | ForInStatement | ForOfStatement;

export interface SwitchStatement extends Statement
{
    readonly statementKind: 'switch';
    readonly expression: ExpressionLite;
    readonly cases: SwitchCase[];
    readonly defaultCase: Statement | undefined;
}

export interface SwitchCase
{
    readonly pattern: ExpressionLite;
    readonly body: Statement;
}

export interface ReturnStatement extends Statement
{
    readonly statementKind: 'return';
    readonly value: ExpressionLite | undefined;
}

export interface BreakStatement extends Statement
{
    readonly statementKind: 'break';
    readonly label?: string;
}

export interface ContinueStatement extends Statement
{
    readonly statementKind: 'continue';
    readonly label?: string;
}

export interface BlockStatement<TStatement extends Statement = Statement> extends Statement
{
    readonly statementKind: 'block';
    readonly statements: TStatement[];
}

export interface ExpressionStatement<TExpression extends ExpressionLite = ExpressionLite> extends Statement
{
    readonly statementKind: 'expression';
    readonly expression: TExpression;
}

export interface FunctionDeclaration<TType> extends Statement
{
    readonly statementKind: 'function-declaration';
    readonly name: string;
    readonly parameters: ParameterDeclaration<TType>[];
    returnType?: TType | undefined;
    readonly body: Located & BlockStatement;
    readonly generic?: GenericParameter<TType>[] | undefined;
    readonly exported: boolean;
}

export interface ParameterDeclaration<TType> extends ExpressionLite
{
    type: 'parameter-declaration';
    readonly name: string;
    readonly paramType: TType;
    readonly mutable: boolean;
    readonly optional?: boolean | undefined;
    readonly rest?: boolean | undefined;
    readonly defaultValue?: ExpressionLite | undefined;
}

export interface GenericParameter<TType>
{
    readonly name: string;
    readonly constraints?: TypeExpression<TType>[];
}

/**
 * Program root node.
 */
export interface Program<TStatement extends Statement = Statement> 
{
    readonly statementKind: 'program';
    readonly statements: TStatement[];
}
