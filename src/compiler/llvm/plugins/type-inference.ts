
import { collectPendingDeclarations } from '../../semantic/plugins/type-inference/_pending.js';
import { LLVMTypeInferenceTryStatementPlugin } from './type-inference/try.js';
import { LLVMTypeInferenceVariableDeclarationWalkerPlugin } from './type-inference/variable-declaration.js';
import { TypeInferenceFunctionDeclarationWalkerPlugin } from './type-inference/function-declaration.js';
import { TypeInferenceBlockStatementWalkerPlugin } from './type-inference/block.js';
import { TypeInferenceReturnStatementWalkerPlugin } from './type-inference/return-statement.js';
import { TypeInferenceCallExpressionWalkerPlugin } from './type-inference/call.js';
import { TypeInferenceBinaryExpressionWalkerPlugin } from './type-inference/binary.js';
import { TypeInferenceUnaryExpressionWalkerPlugin } from './type-inference/unary.js';
import { TypeInferenceTernaryExpressionWalkerPlugin } from './type-inference/ternary.js';
import { TypeInferenceAssignmentExpressionWalkerPlugin } from './type-inference/assignment.js';
import { TypeInferenceMemberExpressionWalkerPlugin } from './type-inference/member.js';
import { TypeInferenceConstantExpressionWalkerPlugin } from './type-inference/constant.js';
import { TypeInferenceClassDeclarationPlugin } from './type-inference/class.js';
import { TypeInferenceParameterExpressionWalkerPlugin } from './type-inference/parameter.js';
import { TypeInferenceLambdaExpressionWalkerPlugin } from './type-inference/lambda.js';
import { TypeInferenceNewExpressionWalkerPlugin } from './type-inference/new.js';
import { TypeInferenceInstantiateExpressionWalkerPlugin } from './type-inference/instantiate.js';
import { TypeInferenceForStatementWalkerPlugin } from './type-inference/for-statement.js';
import { i32Type, f32Type, f64Type, i64Type, type LLVMIRType } from '../../../llvm-adapter/llvm-ir-ast.js';
import { SemanticContext } from '../../../shared/SemanticContext.js';
import { PhaseHolder, type PipelineContext, type PipelineRunResult } from '../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../shared/extensions.js';
import type { ExpressionLite, IdentifierExpression } from '../../../parser/expressions/index.js';
import type { ExtensionLoader } from '../../../shared/extension-loader.js';
import type { Program } from '../../../parser/statements/index.js';
import type { LLVMTypeInferenceContext } from '../index.js';
import { TypeInferenceImportStatementPlugin } from './type-inference/import.js';
import type { CompilationOptions } from '../../types.js';

// ============================================================================
// Type Inference Analyzer
// ============================================================================

/**
 * Infers types for expressions, especially function calls.
 * Assigns LLVM return types to call expressions when possible.
 * Persists inferred types using context.setType so codegen can query types.
 */
export class TypeInferenceAnalyzer
    extends PhaseHolder<LLVMIRType,
        'llvmInferType',
        LLVMTypeInferenceContext, LocatedASTNode, LocatedASTNode, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>
// implements SemanticAnalyzer<'inferType', LLVMIRType, LLVMTypeInferenceContext, TypeInferenceAnalyzer>
{
    constructor()
    {
        super('llvmInferType')
    }

    readonly phaseRoot = 'llvmInferType';

    createContext(context: PipelineContext<any>, loader: ExtensionLoader<LLVMIRType>, options: CompilationOptions<LLVMIRType>): LLVMTypeInferenceContext
    {
        return Object.assign(new SemanticContext<'llvmInferType', LLVMIRType>(this.phaseRoot, {
            currentScope: {
                variables: new Map(),
                types: new Map(),
                facts: []
            }, scopeStack: [], scopeMap: new Map()
        }, context.executedPhases), {
            functionReturnTypes: new Map<string, LLVMIRType>(),
            modules: options.compiledModules!,
            operators: options.operators!
        });
    }

    firstTimeInitialize(loader: ExtensionLoader<LLVMIRType>): void
    {
        super.firstTimeInitialize(loader);
        this.pluginOverrideRegistry.registerPlugin(new LLVMTypeInferenceVariableDeclarationWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceFunctionDeclarationWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceBlockStatementWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceReturnStatementWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceCallExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceBinaryExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceUnaryExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceTernaryExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceAssignmentExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceMemberExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceConstantExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceClassDeclarationPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceParameterExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceLambdaExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceNewExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceInstantiateExpressionWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceForStatementWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin(new LLVMTypeInferenceTryStatementPlugin());
        this.pluginOverrideRegistry.registerPlugin(new TypeInferenceImportStatementPlugin());
    }

    readonly priority = 10; // Run early, before ownership analysis

    can_llvmInferType(node: LocatedASTNode): node is Located & Program
    {
        return 'statementKind' in node && node.statementKind === 'program';
    }

    llvmInferType(node: LocatedASTNode, context: LLVMTypeInferenceContext, composer: any): PipelineRunResult<LocatedASTNode>
    {
        if ('statementKind' in node && node.statementKind === 'program')
        {
            return this.analyzeProgram(node as Located & Program, context);
        }
        return super.walk(node, context, composer);
    }

    // private errors: AnalysisError[] = [];
    // private warnings: AnalysisWarning[] = [];


    // private reset(): void
    // {
    //     this.errors = [];
    //     this.warnings = [];
    // }

    analyzeProgram(program: Located & Program, context: LLVMTypeInferenceContext): PipelineRunResult<LocatedASTNode>
    {
        // this.reset();

        const ctx = context as { scopeStack?: unknown[] };

        const enterScope = !ctx.scopeStack?.length;
        if (enterScope)
        {
            context.enterScope(program);
        }

        (context as { pendingTopLevel?: unknown }).pendingTopLevel = collectPendingDeclarations(program);
        const result = super.walk(program, context, this);

        if (enterScope)
            context.exitScope(program);

        return result;
    }

    public resolveNumericType(
        leftType?: LLVMIRType,
        rightType?: LLVMIRType
    ): LLVMIRType | undefined
    {
        const left = leftType?.kind;
        const right = rightType?.kind;
        const kinds: string[] = [];
        if (left)
            kinds.push(left as string);
        if (right)
            kinds.push(right as string);
        if (kinds.includes('double')) return f64Type;
        if (kinds.includes('float')) return f32Type;
        if (kinds.includes('i64')) return i64Type;
        if (kinds.includes('i32')) return i32Type;
        return undefined;
    }

    // protected isComparisonOperator(operator: string): boolean
    // {
    //     return ['==', '!=', '<', '<=', '>', '>='].includes(operator);
    // }

    // protected isLogicalOperator(operator: string): boolean
    // {
    //     return ['&&', '||'].includes(operator);
    // }

    public getFunctionName(method: unknown): string | undefined
    {
        if (typeof method === 'string')
        {
            return method;
        }

        if (method && typeof method === 'object')
        {
            if ('name' in method)
            {
                return (method as IdentifierExpression).name;
            }
            if ('value' in method)
            {
                return String((method).value);
            }
        }

        return undefined;
    }
}