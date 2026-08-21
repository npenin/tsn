import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import { type TypeExpression } from '../../../../parser/types.js';
import type { FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { undefinedType, voidType, type Type } from './_types.js';

export class TypeInferenceFunctionDeclarationWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & FunctionDeclaration<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite>('inferType',
        function (expression: LocatedASTNode): expression is Located & FunctionDeclaration<any>
        {
            return 'statementKind' in expression && expression.statementKind === 'function-declaration';
        }
        ,
        function (
            statement: Located & FunctionDeclaration<Type<any>>,
            context,
            walker
        )
        {
            const functionStack = context.functionStack ??= [];
            functionStack.push({ name: statement.name, returnTypes: [statement.returnType] });

            // if (statement.returnType?.internalType)
            // {
            //     context.functionReturnTypes.set(statement.name, statement.returnType.internalType);
            // }

            context.enterScope(statement);
            try
            {
                for (const param of statement.parameters ?? [])
                {
                    if (param?.name)
                    {
                        const paramType = param.paramType;
                        context.registerVariable({
                            name: param.name,
                            type: param.optional && !param.defaultValue ? {
                                kind: 'union', members: [paramType, undefinedType]
                            } : paramType,
                            mutable: !!param.mutable,
                            exported: false,
                            isParameter: true,
                        });
                        context.setType(param, paramType);
                    }
                }

                for (const stmt of statement.body?.statements ?? [])
                {
                    augmentResults(context, walker.inferType(stmt as LocatedASTNode, context, walker));
                }

                if (!statement.returnType)
                {
                    statement.returnType = voidType;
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
