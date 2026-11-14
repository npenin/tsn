import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import { type TypeExpression } from '../../../../parser/types.js';
import type { FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { typesEqual } from './_type-match.js';
import { registerTypeParams } from './_inheritance.js';
import { undefinedType, unknownType, voidType, type Type } from './_types.js';

export class TypeInferenceFunctionDeclarationWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & FunctionDeclaration<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite>('inferType',
        function (expression: LocatedASTNode): expression is Located & FunctionDeclaration<any>
        {
            return 'type' in expression && expression.type === 'function-declaration';
        }
        ,
        function (
            statement: Located & FunctionDeclaration<Type<any>>,
            context,
            walker
        )
        {
            registerTypeParams((statement as { generic?: readonly { name?: unknown }[] }).generic);
            const functionStack = context.functionStack ??= [];
            functionStack.push({ name: statement.name, modifiers: { isAsync: statement.isAsync }, returnTypes: [statement.returnType] });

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
                        const paramType = param.declaredType;
                        if (typeof param.name !== 'string')
                            return context.reportUnrecoverableError('Destructured parameters are not yet supported')
                        context.registerVariable({
                            name: param.name,
                            type: param.optional && !param.initializer ? {
                                kind: 'union', members: [paramType!, undefinedType]
                            } : paramType!,
                            mutable: !!param.mutable,
                            exported: false,
                            isParameter: true,
                        });
                        context.setType(param, paramType!);
                    }
                }

                for (const stmt of statement.body?.statements ?? [])
                {
                    augmentResults(context, walker.inferType(stmt as LocatedASTNode, context, walker));
                }

                if (!statement.returnType)
                {
                    // no annotation (arrow / function expression): the type of what the body returns, `void` if nothing
                    const returned = (functionStack.at(-1)?.returnTypes ?? []).filter((type): type is Type<any> => !!type && !(type.kind === 'primitive' && type.name === 'void'));
                    const widened = returned.map(type => type.kind === 'literal' ? type.parent as Type<any> : type);
                    const distinct = widened.filter((type, index) => widened.findIndex(other => other === type || typesEqual(other, type)) === index);
                    statement.returnType = distinct.length === 0 ? voidType : distinct.length === 1 ? distinct[0]! : { kind: 'union', members: distinct };
                }
            }
            finally
            {
                context.exitScope(statement);
                functionStack.pop();
            }

            if (context.currentPhase === 'inferType')
                context.setType(statement, {
                    kind: 'function',
                    parameters: (statement.parameters ?? []).map(parameter => ({
                        ...parameter,
                        type: parameter.declaredType ?? unknownType
                    })),
                    returnType: statement.returnType ?? voidType
                });

            return context;
        })
{
}
