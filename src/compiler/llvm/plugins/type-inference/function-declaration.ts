import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import { type TypeExpression } from '../../../../parser/types.js';
import type { FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { voidType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';

export class TypeInferenceFunctionDeclarationWalkerPlugin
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
            functionStack.push({ name: statement.name, modifiers: { isAsync: statement.isAsync }, returnTypes: [statement.returnType] });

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
                        const paramType = param.declaredType;
                        if (typeof param.name !== 'string')
                            return context.reportRecoverableError('not supported destructured variable registration');
                        context.registerVariable({
                            name: param.name,
                            type: paramType!,
                            mutable: !!param.mutable,
                            exported: false,

                        });
                    }
                }

                for (const stmt of statement.body?.statements ?? [])
                {
                    augmentResults(context, walker.llvmInferType(stmt as LocatedASTNode, context, walker));
                }

                if (!statement.returnType)
                {
                    statement.returnType = { kind: 'native', native: voidType };
                    // context.functionReturnTypes.set(statement.name, voidType);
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
