import type { Type } from '../compiler/semantic/plugins/type-inference/_types.js';
import type { Expression, ExpressionLite } from '../parser/expressions/expression.js';
import type { Statement } from '../parser/statements/index.js';
import type { Scope, VariableInfo, TypeExpression } from '../parser/types.js';
import type { PhaseName, PipelineContext } from '../pipeline/types.js';
import type { CodeGenContext } from './CodeGenContext.js';
import type { Located } from './extensions.js';


export interface ISemanticContext<Kind = string, TPhase extends PhaseName = PhaseName>
    extends PipelineContext<TPhase>
{
    // codeGen?: CodeGenContext;

    readonly currentScope: Scope<Kind>;
    readonly scopeMap: Map<Located & Statement, Scope<Kind>>;
    readonly scopeStack: Scope<Kind>[];

    /**
     * Enter a new scope.
     */
    enterScope(statement: ExpressionLite | Statement): Scope<Kind>;

    /**
     * Exit the current scope.
     */
    exitScope(statement: ExpressionLite | Statement): Scope<Kind>;

    /**
     * Declare a variable in the current scope.
     */
    registerVariable<TExtension = {}>(info: Omit<VariableInfo<Kind>, 'lifetime' | 'ownership' | 'borrowCount' | 'mutableBorrowed'> & TExtension): void;

    /**
     * Look up a variable.
     */
    lookupVariable<TExtension = {}>(name: string): (VariableInfo<Kind> & TExtension) | undefined;

    /**
     * Get the inferred type for an expression.
     */
    getType(expr: ExpressionLite | Statement): Type<Kind> | undefined;

    /**
     * Set the inferred type for an expression.
     */
    setType(expr: ExpressionLite | Statement, type: Type<Kind>): void;
}
