import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { type TypeExpression } from '../../../../parser/types.js';
import type { ReturnStatement, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { voidType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

export class TypeInferenceReturnStatementWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ReturnStatement, LocatedASTNode>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & ReturnStatement
        {
            return 'statementKind' in expression && expression.statementKind === 'return';
        },

        function (
            statement: Located & ReturnStatement,
            context: LLVMTypeInferenceContext,
            walker
        )
        {
            const currentFunction = context.functionStack?.at(-1) as ({
                name: string;
                returnType?: Type<LLVMIRType>;
            } | undefined);

            if (statement.value)
            {
                augmentResults(context, walker.llvmInferType(statement.value as LocatedASTNode, context, walker));
            }

            // if (!currentFunction)
            //     return context.reportRecoverableError('Return statement is not inside a function');

            const inferredType = (statement.value ? context.getType(statement.value) : undefined) ?? { kind: 'native', native: voidType };

            if (currentFunction)
            {
                if (!currentFunction.returnType)
                {
                    currentFunction.returnType = inferredType;

                    // context.functionReturnTypes.set(currentFunction.name, inferredType);
                    return context;
                }

                if (currentFunction.returnType?.kind !== inferredType.kind)
                {
                    const expectedKind = currentFunction.returnType?.kind ?? 'unknown';
                    return context.reportRecoverableError(
                        `Conflicting return types in function '${currentFunction.name}': expected '${expectedKind}', got '${inferredType.kind}'`
                    );
                }
            }

            return context;
        })
{ }
