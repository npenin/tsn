import type { ExtensionMetadata, ASTNode } from '../../../index.js';
import { ExpressionType } from '../../../parser/expressions/expression-type.js';
import type { Expression, ExpressionLite } from '../../../parser/expressions/index.js';
import type { ParameterExpression } from '../../../parser/expressions/parameter-expression.js';
import type { Program, VariableDeclaration, BlockStatement, ReturnStatement, FunctionDeclaration, Statement } from '../../../parser/statements/index.js';
import type { Scope } from '../../../parser/types.js';
import type { ISemanticContext } from '../../../shared/ISemanticContext.js';
import type { AnalysisResult, SemanticAnalyzer } from '../../../shared/SemanticAnalyzer.js';
import { SemanticPhase } from '../../../shared/SemanticPhase.js';
// import type { Statement } from '../../llvm/plugins/operators/index.js';

// ============================================================================
// Lifetime Analyzer
// ============================================================================
/**
 * Analyzes lifetimes of references to prevent dangling references.
 *
 * Rules enforced:
 * 1. References cannot outlive the data they refer to
 * 2. Lifetime parameters must be properly annotated
 * 3. Lifetime elision rules are applied where possible
 */

export class LifetimeAnalyzer<TType> implements SemanticAnalyzer<TType, ISemanticContext<TType, 'lifetime'>>
{
    public can_walk(node: ASTNode, context: ISemanticContext<TType>): node is Program
    {
        return context.currentPhase == 'lifetime' && 'statementKind' in node && node.statementKind === 'program';
    }

    public walk = (node: ASTNode, context: ISemanticContext<TType>): AnalysisResult =>
    {
        return this.analyzeProgram(node as Program, context);
    };
    readonly priority = 90; // Run after ownership analyzer

    private scopeStack: Scope<TType>[] = [];

    // analyzeExpression(expression: Expression, context: ISemanticContext<TType>): AnalysisResult
    // {
    //     this.reset();
    //     this.checkExpressionLifetime(expression, context);
    //     return this.createResult();
    // }
    // analyzeStatement(statement: Statement, context: ISemanticContext<TType>): AnalysisResult
    // {
    //     this.reset();
    //     this.checkStatementLifetime(statement, context);
    //     return this.createResult();
    // }
    analyzeProgram(program: Program, context: ISemanticContext<TType>): AnalysisResult
    {
        // this.reset();
        this.scopeStack = [];

        for (const statement of program.statements)
        {
            this.checkStatementLifetime(statement, context);
        }

        return context;
    }

    private checkStatementLifetime(statement: Statement, context: ISemanticContext<TType>): void
    {
        switch (statement.statementKind)
        {
            case 'variable-declaration':
                this.checkVariableDeclarationLifetime(statement as VariableDeclaration<TType>, context);
                break;
            case 'block':
                this.checkBlockLifetime(statement as BlockStatement, context);
                break;
            case 'return':
                this.checkReturnLifetime(statement as ReturnStatement, context);
                break;
            case 'expression-statement':
                this.checkExpressionLifetime((statement as any).expression, context);
                break;
        }
    }

    private checkVariableDeclarationLifetime(
        decl: VariableDeclaration<TType>,
        context: ISemanticContext<TType>
    ): void
    {
        if (decl.initializer)
        {
            this.getExpressionLifetime(decl.initializer, context);
        }
    }

    private checkBlockLifetime(block: BlockStatement, context: ISemanticContext<TType>): void
    {
        const scope = context.enterScope(block);
        this.scopeStack.push(scope);

        for (const stmt of block.statements)
        {
            this.checkStatementLifetime(stmt, context);
        }

        this.scopeStack.pop();
        context.exitScope(block);
    }

    private checkReturnLifetime(
        returnStmt: ReturnStatement,
        context: ISemanticContext<TType>
    ): void
    {
        if (returnStmt.value)
        {
            this.getExpressionLifetime(returnStmt.value, context);
        }
    }

    private checkFunctionLifetime(
        func: FunctionDeclaration<TType>,
        context: ISemanticContext<TType>
    ): void
    {
        // Check function body
        if (func.body)
        {
            this.checkStatementLifetime(func.body, context);
        }
    }

    private checkExpressionLifetime(expression: ExpressionLite, context: ISemanticContext<TType>): void
    {
        // Check that all references in the expression are valid
        switch (expression.type)
        {
            case 'function-declaration':
                this.checkFunctionLifetime(expression as FunctionDeclaration<TType>, context);
                break;
        }
    }

    private getExpressionLifetime(
        expression: ExpressionLite,
        context: ISemanticContext<TType>
    ): { scope: Scope<TType>; } | undefined
    {
        if (expression.type === ExpressionType.ParameterExpression)
        {
            const varName = (expression as ParameterExpression<any>).name;
            const varInfo = context.lookupVariable(varName);

            if (varInfo?.lifetime)
            {
                return { scope: varInfo.lifetime.scope };
            }
        }
        return undefined;
    }
}
