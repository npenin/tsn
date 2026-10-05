import { typeToLLVM, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Program } from '../../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { augmentResults, type Located, type LocatedASTNode, type PipelineRunResult } from '../../../../index.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { Compiler } from '../../../compiler.js';
import fs from 'node:fs';
import path from 'node:path';
import type { CompiledModuleInfo, ImportResolverContext } from '../../../semantic/plugins/resolve-import/root.js';
import { ImportResolverAnalyzer, registerCompiledModule, resolveImportPath } from '../../../semantic/plugins/resolve-import/root.js';
import { asFailure } from '../../../../parser/parser.js';

export class TypeInferenceImportStatementPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ImportDeclaration, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType', function (expression: LocatedASTNode): expression is Located & ImportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'import-declaration';
    },
        function (
            this: TypeInferenceImportStatementPlugin,
            expression: Located & ImportDeclaration,
            context: LLVMTypeInferenceContext,
            walker: TypeInferenceAnalyzer
        ): PipelineRunResult<LocatedASTNode>
        {
            const resolveImportContext = context.executedPhases.resolveImport as ImportResolverContext<LLVMIRType> | undefined;
            const moduleInfo = this.ensureModuleInfo(expression, context, resolveImportContext);

            if (!moduleInfo.success)
            {
                return asFailure(augmentResults(context, moduleInfo));
            }

            for (const x of expression.imports)
            {
                const exportType = moduleInfo.output!.exports[x.name];
                if (exportType === undefined)
                    context.reportUnrecoverableError(`Module ${expression.from} does not export ${x.name}`, expression.loc);
                else
                {
                    context.registerVariable({
                        name: x.alias ?? x.name,
                        exported: false,
                        mutable: false,
                        isExternal: true,
                        type: { kind: 'native', native: typeToLLVM(exportType) },
                    });
                }
            }

            return context;
        })
{
    private ensureModuleInfo(
        expression: Located & ImportDeclaration,
        context: LLVMTypeInferenceContext,
        resolveImportContext?: ImportResolverContext<LLVMIRType>
    ): PipelineRunResult<CompiledModuleInfo<LLVMIRType>> 
    {

        const resolvedPath = resolveImportContext?.baseDir
            ? resolveImportPath(expression.from, resolveImportContext.baseDir)
            : expression.from;

        const cached = context.modules.get(expression.from);
        if (cached)
            return cached;

        return ImportResolverAnalyzer.importModule(resolvedPath, (context.executedPhases.resolveImport as ImportResolverContext<LLVMIRType>).options);
    }
}
