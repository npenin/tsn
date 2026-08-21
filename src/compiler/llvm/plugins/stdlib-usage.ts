import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../parser/expressions/expression-type.js';
import type { CallExpression } from '../../../parser/expressions/call-expression.js';

import type { Program, Statement } from '../../../parser/statements/index.js';
import type { ImportDeclaration } from '../../plugins/statements/import-declaration.js';
import type { Located, LocatedASTNode } from '../../../shared/extensions.js';
import type { AnalysisResult, SemanticAnalyzer } from '../../../shared/SemanticAnalyzer.js';
import type { LLVMCodeGenContext } from '../codeGenContext.js';
import { declareStandardLibraryExternal, getStandardLibrary, isStandardLibrary, StandardLibraries, type StdLibModule } from './stdlib-handler.js';
import type { ISemanticContext } from '../../../shared/ISemanticContext.js';
import type { LLVMIRType } from '../../../llvm-adapter/llvm-ir-ast.js';
import { augmentResults, PhaseHolder, type PhaseSupport } from '../../../pipeline/index.js';
import type { TypeInferenceContext } from '../../semantic/plugins/type-inference.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';

interface StdlibImportInfo
{
    module: StdLibModule;
    name: string;
    params: readonly string[];
}

const STDLIB_IMPORTS_KEY = '__stdlibImports';

type StdlibImportsContext = {
    [STDLIB_IMPORTS_KEY]?: Map<string, StdlibImportInfo>;
};

/**
 * Context object for stdlib usage walking
 */
export interface StdlibAnalysisContext extends ISemanticContext<LLVMIRType, 'llvm-stdlib-usage'>
{
    // codeGen: LLVMCodeGenContext;
    imports: Map<string, StdlibImportInfo>;
    used: Map<StdLibModule, Set<string>>;
}

export function getStdlibImportMap(context: StdlibAnalysisContext): Map<string, StdlibImportInfo> | undefined
{
    return (context as StdlibImportsContext)[STDLIB_IMPORTS_KEY];
}

function setStdlibImportMap(context: StdlibAnalysisContext, map: Map<string, StdlibImportInfo>): void
{
    (context as StdlibImportsContext)[STDLIB_IMPORTS_KEY] = map;
}

export class LLVMStdlibUsageAnalyzer
    extends PhaseHolder<LLVMIRType, 'llvm-stdlib-usage', StdlibAnalysisContext, LocatedASTNode, LocatedASTNode, LocatedASTNode>
    implements
    // PhaseSupport<'inferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ImportDeclaration>,
    SemanticAnalyzer<LLVMIRType, StdlibAnalysisContext, LLVMStdlibUsageAnalyzer>
{
    readonly phaseRoot = 'llvm-stdlib-usage';

    constructor()
    {
        super('llvm-stdlib-usage');
        this.pluginOverrideRegistry.registerPlugin(new StdlibCallWalkerPlugin());
        this.pluginOverrideRegistry.registerPlugin({
            "can_llvm-stdlib-usage"(node: LocatedASTNode): boolean
            {
                return 'type' in node && node.type == 'const';
            },

            'llvm-stdlib-usage'(node, context)
            {
                return context.pass(node);
            }
        });
        this.pluginOverrideRegistry.registerPlugin({
            "can_llvm-stdlib-usage"(node: LocatedASTNode): boolean
            {
                return 'type' in node && node.type == 'type-expression';
            },

            'llvm-stdlib-usage'(node, context)
            {
                return context.pass(node);
            }
        });
    }

    // can_inferType(node: LocatedASTNode): node is Located & (ImportDeclaration)
    // {
    //     return 'statementKind' in node && node.statementKind == 'import-declaration';
    // }

    // inferType(node: Located & ImportDeclaration, context: LLVMTypeInferenceContext)
    // {
    //     if (node.from === 'std:libc')
    //     {
    //         const stdlibc = StandardLibraries['std:libc'];
    //         node.imports.forEach(x =>
    //         {
    //             const name = x.name as keyof typeof stdlibc;
    //             if (name in stdlibc)
    //                 context.functionReturnTypes.set(x.name, stdlibc[name].returnType);
    //         });
    //     }
    //     return context.pass(node);
    // }

    can_walk(node: LocatedASTNode, context: StdlibAnalysisContext): node is Located & (Program<Located & Statement>)
    {
        return context.currentPhase == 'llvm-stdlib-usage' && 'statementKind' in node && node.statementKind === 'program';
    }

    ['llvm-stdlib-usage'](node: LocatedASTNode, context: StdlibAnalysisContext): AnalysisResult
    {
        if (this.can_walk(node, context))
        {
            const importMap = new Map<string, StdlibImportInfo>();
            const used = new Map<StdLibModule, Set<string>>();

            for (const statement of node.statements)
            {
                if (statement.statementKind === 'import-declaration')
                {
                    const importDecl = statement as Located & (ImportDeclaration);
                    if (isStandardLibrary(importDecl.from))
                    {
                        const stdlib = getStandardLibrary(importDecl.from);
                        for (const spec of importDecl.imports)
                        {
                            const localName = spec.alias || spec.name;
                            const funcDef = stdlib[spec.name as keyof typeof stdlib] as { params: readonly string[] } | undefined;
                            const params = funcDef?.params ?? [];
                            importMap.set(localName, { module: importDecl.from, name: spec.name, params });
                        }
                    }
                }
            }

            setStdlibImportMap(context, importMap);

            context.imports = importMap;
            context.used = used;
        }

        augmentResults(context, super.walk(node, context, this));
        // if (this.can_walk(node, context))
        //     for (const [modulePath, names] of context.used)
        //     {
        //         for (const name of names)
        //         {

        //                 declareStandardLibraryExternal(context.codeGen.module, modulePath, name);
        //         }
        //     }

        return context;
    }
}

class StdlibCallWalkerPlugin<TContext extends StdlibAnalysisContext> implements PhaseSupport<'llvm-stdlib-usage', TContext, LocatedASTNode, Located & (CallExpression<any, any>), LocatedASTNode, LocatedASTNode, Located & ExpressionLite>
{
    ['can_llvm-stdlib-usage'](expression: LocatedASTNode): expression is Located & (CallExpression<any, any>)
    {
        return 'type' in expression && expression.type === ExpressionType.CallExpression;
    }

    ['llvm-stdlib-usage'](expression: Located & (CallExpression<any, any>), context: TContext, walker: PhaseSupport<'llvm-stdlib-usage', TContext, LocatedASTNode, LocatedASTNode, LocatedASTNode, LocatedASTNode, Located & ExpressionLite>): AnalysisResult
    {
        if (expression.method.type === 'const')
        {
            const methodName = expression.method.value;
            const importInfo = context.imports.get(methodName);
            if (importInfo)
            {
                context.used.set(importInfo.module, (context.used.get(importInfo.module) ?? new Set<string>()).add(importInfo.name));
            }
        }

        const results = walker['llvm-stdlib-usage'](expression.method as unknown as Located & (ExpressionLite), context, walker);
        for (const arg of expression.arguments)
        {
            augmentResults(results, walker['llvm-stdlib-usage'](arg as unknown as Located & (ExpressionLite), context, walker));
        }
        return results;
    }
}

export { LLVMStdlibUsageAnalyzer as StdlibUsageAnalyzer };
