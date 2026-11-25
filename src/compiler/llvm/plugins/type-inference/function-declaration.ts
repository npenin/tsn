
import type { FunctionDeclaration } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { llvmVoidType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { getSemanticVariableType } from './inferred-type.js';
import { llvmTypesEqual } from './_type-match.js';

export class LLVMTypeInferenceFunctionDeclarationWalkerPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & FunctionDeclaration<LLVMIRType>, LocatedASTNode>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & FunctionDeclaration<LLVMIRType>
        {
            return 'statementKind' in expression && expression.statementKind === 'function-declaration';
        }
        ,
        function (
            statement: Located & FunctionDeclaration<LLVMIRType>,
            context,
            walker
        )
        {
            const functionStack = context.functionStack ??= [];
            functionStack.push({ name: statement.name, modifiers: { isAsync: statement.isAsync }, returnTypes: [] });

            // if (statement.returnType?.internalType)
            // {
            // context.functionReturnTypes.set(statement.name, statement.returnType.internalType);
            // }

            context.enterScope(statement);
            try
            {
                for (const param of statement.parameters ?? [])
                {
                    if (param?.name)
                    {
                        if (typeof param.name !== 'string')
                            return context.reportRecoverableError('not supported destructured variable registration');
                        const paramType = getSemanticVariableType(context, statement, param.name)
                            ?? param.declaredType;
                        context.registerVariable({
                            name: param.name,
                            type: paramType!,
                            mutable: !!param.mutable,
                            exported: false,

                        });
                    }
                }

                const bodyStatements = statement.body ? statement.body.statements : undefined;
                for (let bodyIndex = 0; bodyStatements && bodyIndex < bodyStatements.length; bodyIndex++)
                {
                    const stmt = bodyStatements[bodyIndex]!;
                    augmentResults(context, walker.llvmInferType(stmt as LocatedASTNode, context, walker));
                }

                if (!statement.returnType)
                {
                    const inferredReturnTypes = functionStack.at(-1)!.returnTypes;
                    const returnType = inferredReturnTypes[0];
                    if (returnType && inferredReturnTypes.some(type => !type || type.kind !== 'native'
                        || returnType.kind !== 'native'
                        || !llvmTypesEqual(type.native, returnType.native)))
                        return context.reportRecoverableError(`Conflicting return types in function '${statement.name}'`);

                    statement.returnType = returnType ?? { kind: 'native', native: llvmVoidType };
                }
            }
            finally
            {
                context.exitScope(statement);
                functionStack.pop();
            }

            return context;
        })
{
}
