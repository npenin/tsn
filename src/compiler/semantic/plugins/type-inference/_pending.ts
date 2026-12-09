import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { Program, Statement, VariableDeclaration } from '../../../../parser/statements/index.js';
import type { SemanticContext } from '../../../../shared/SemanticContext.js';

/**
 * Module-level variables can be used by functions / classes declared before them (`function f() { return table; }
 * ... const table = ...`). Inference walks the file in order, so such a variable is inferred on demand when the first
 * use finds it missing.
 */
export interface PendingDeclarations
{
    pendingTopLevel?: Map<string, Located & VariableDeclaration<any>> | undefined;
}

export function collectPendingDeclarations(program: Located & Program, includeClasses = false): Map<string, Located & VariableDeclaration<any>>
{
    const pending = new Map<string, Located & VariableDeclaration<any>>();
    for (const statement of program.statements as unknown as { statementKind?: string; declaration?: unknown; name?: unknown; statements?: unknown[]; variableDeclarationGroup?: boolean }[])
    {
        const declaration = (statement.statementKind === 'export-declaration' && statement.declaration ? statement.declaration : statement) as { statementKind?: string; name?: unknown };
        // a class used before its declaration (`new Later()` in an earlier class): its inference is guarded against running twice
        if ((declaration.statementKind === 'variable-declaration' || includeClasses && declaration.statementKind === 'class-declaration') && typeof declaration.name === 'string')
            pending.set(declaration.name, declaration as Located & VariableDeclaration<any>);
    }
    return pending;
}

/** Infers the pending module-level variable `name` now, in the program scope. Returns whether one was found. */
export function resolvePendingDeclaration(
    context: SemanticContext<any, any> & PendingDeclarations,
    name: string,
    infer: (declaration: Located & VariableDeclaration<any>) => unknown,
): boolean
{
    const declaration = context.pendingTopLevel?.get(name);
    if (!declaration)
        return false;
    context.pendingTopLevel!.delete(name);

    // infer in the program scope, then come back to wherever the use is
    const inner = context.scopeStack.splice(1);
    const savedScope = context.currentScope;
    context.currentScope = context.scopeStack[0]!;
    try
    {
        infer(declaration);
        (declaration as { inferenceDone?: boolean }).inferenceDone = true;
    }
    finally
    {
        context.scopeStack.push(...inner);
        context.currentScope = savedScope;
    }
    return true;
}

export type { LocatedASTNode, Statement };
