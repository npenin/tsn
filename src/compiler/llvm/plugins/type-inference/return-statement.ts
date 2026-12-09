import type { ReturnStatement } from '../../../../parser/statements/index.js';
import { llvmVoidType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { getInferredLLVMType } from './inferred-type.js';

export class LLVMTypeInferenceReturnStatementWalkerPlugin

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
            const currentFunction = context.functionStack?.at(-1);

            if (statement.value)
            {
                augmentResults(context, walker.llvmInferType(statement.value as LocatedASTNode, context, walker));
            }

            // if (!currentFunction)
            //     return context.reportRecoverableError('Return statement is not inside a function');

            const inferredType = statement.value
                ? getInferredLLVMType(context, statement.value)
                : { kind: 'native', native: llvmVoidType } as const;
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for return value', statement.loc);

            if (currentFunction)
                currentFunction.returnTypes.push(inferredType);

            return context;
        })
{ }
