import type { TypeInferenceAnalyzer, TypeInferenceContext } from '../type-inference.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';
import type { Type } from './_types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { Program } from '../../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { Compiler } from '../../../compiler.js';
import fs from 'node:fs';
import path from 'node:path';
import type { ImportResolverContext } from '../../import-resolver.js';
import { resolveImportPath } from '../../import-resolver.js';

export class TypeInferenceImportStatementPlugin
    extends extendWalker<'inferType', TypeInferenceContext<Type<any>>, LocatedASTNode, Located & ImportDeclaration, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType', function (expression: LocatedASTNode): expression is Located & ImportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'import-declaration';
    },
        function (
            this: TypeInferenceImportStatementPlugin,
            expression: Located & ImportDeclaration,
            context: TypeInferenceContext<Type<any>>,
            walker: TypeInferenceAnalyzer<any>
        ): PipelineRunResult<LocatedASTNode>
        {
            const resolveImportContext = context.executedPhases.resolveImport as ImportResolverContext<Type<any>> | undefined;
            const moduleInfo = this.ensureModuleInfo(expression, context, resolveImportContext);

            for (const x of expression.imports)
            {
                if (!moduleInfo)
                {
                    context.reportWarning(`Module ${expression.from} could not be resolved`, expression.loc);
                    continue;
                }

                const exportType = moduleInfo.exports[x.name];
                if (exportType === undefined)
                {
                    context.reportWarning(`Module ${expression.from} does not export ${x.name}`, expression.loc);
                    continue;
                }

                context.registerVariable({
                    name: x.alias ?? x.name,
                    exported: false,
                    mutable: false,
                    isExternal: true,
                    type: exportType,
                });
            }

            return context.pass(expression);
        })
{
    private ensureModuleInfo(
        expression: Located & ImportDeclaration,
        context: TypeInferenceContext<Type<any>>,
        resolveImportContext?: ImportResolverContext<Type<any>>
    )
    {
        const cached = context.modules.get(expression.from);
        if (cached)
            return cached;

        const resolvedPath = resolveImportContext?.baseDir
            ? resolveImportPath(expression.from, resolveImportContext.baseDir)
            : expression.from;

        const cachedResolved = resolvedPath && resolvedPath !== expression.from ? context.modules.get(resolvedPath) : undefined;
        if (cachedResolved)
        {
            context.modules.set(expression.from, cachedResolved);
            return cachedResolved;
        }

        if (!resolvedPath || resolvedPath === expression.from)
            return undefined;

        try
        {
            const source = fs.readFileSync(resolvedPath, 'utf8');
            const compiledModules: Map<string, PipelineRunResult<{ program: Program; exports: Record<string, Type<any>> }>> = context.modules;
            const compiler = new Compiler<Type<any>, any>({
                ...resolveImportContext?.options,
                phases: resolveImportContext?.options?.phases ?? ['parse', 'resolveImport', 'inferType'],
                source: resolvedPath,
                loader: resolveImportContext?.loader ?? ({} as any),
                compiledModules,
            });

            const result = compiler.compile(source, path.basename(resolvedPath), true);
            const inferredModuleContext = result.executedPhases?.inferType as TypeInferenceContext<Type<any>> | undefined;
            const exports = Object.fromEntries(
                Array.from(inferredModuleContext?.currentScope?.variables?.entries() ?? []).map(([name, variable]) => [name, variable.type])
            );

            const entry = { program: result.output ?? { statementKind: 'program', statements: [] }, exports };
            context.modules.set(resolvedPath, entry as any);
            context.modules.set(expression.from, entry as any);
            return entry as any;
        }
        catch (error)
        {
            context.reportWarning(`Could not load module ${expression.from}: ${error instanceof Error ? error.message : String(error)}`, expression.loc);
            return undefined;
        }
    }
}
