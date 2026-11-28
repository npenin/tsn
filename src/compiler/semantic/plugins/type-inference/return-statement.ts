import type { TypeInferenceAnalyzer } from '../type-inference.js';
import type { ReturnStatement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { voidType, type Type } from './_types.js';
import type { ExpressionLite } from '../../../../parser/expressions/index.js';
import { contextualizeLambdas, contextualizeObjectLiteral } from './_implicit-casts.js';

export class TypeInferenceReturnStatementWalkerPlugin

    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ReturnStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & ReturnStatement
        {
            return 'statementKind' in expression && expression.statementKind === 'return';
        },

        function (
            statement: Located & ReturnStatement,
            context: TypeInferenceContext<any>,
            walker: TypeInferenceAnalyzer<any>
        )
        {
            const currentFunction = context.functionStack?.at(-1) as ({
                name: string;
                returnTypes: Type<any>[];
            } | undefined);

            if (statement.value)
            {
                contextualizeLambdas(statement.value as ExpressionLite, currentFunction?.returnTypes[0], context);
                const valueResult = walker.inferType(statement.value as LocatedASTNode, context, walker);
                augmentResults(context, valueResult);
                // operators with a `replace` hook (`x++`, `+=`, `??`) return a new node
                if (valueResult.output && valueResult.output !== statement.value as unknown)
                    (statement as { value: unknown }).value = valueResult.output;
                contextualizeObjectLiteral(statement.value as ExpressionLite, currentFunction?.returnTypes[0], context);
            }

            // if (!currentFunction)
            //     return context.reportRecoverableError('Return statement is not inside a function');

            const inferredType = (statement.value ? context.getType(statement.value) : undefined) ?? voidType;

            if (currentFunction)
            {
                currentFunction.returnTypes.push(inferredType);

                // if (currentFunction.returnType.internalType?.kind !== inferredType.kind)
                // {
                //     const expectedKind = currentFunction.returnType.internalType?.kind ?? 'unknown';
                //     return context.reportRecoverableError(
                //         `Conflicting return types in function '${currentFunction.name}': expected '${expectedKind}', got '${inferredType.kind}'`
                //     );
                // }
            }

            return context;
        })
{ }
