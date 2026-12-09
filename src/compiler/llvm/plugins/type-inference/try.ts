import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { TryStatement } from '../../../../parser/statements/index.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { getSemanticVariableType } from './inferred-type.js';

export class LLVMTypeInferenceTryStatementPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & TryStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (node: LocatedASTNode): node is Located & TryStatement
        {
            return 'statementKind' in node && node.statementKind === 'try';
        },
        function (statement, context, walker)
        {
            augmentResults(context, walker.llvmInferType(statement.body as LocatedASTNode, context, walker));
            if (statement.catchBody)
            {
                context.enterScope(statement);
                try
                {
                    if (statement.catchVariable)
                    {
                        const type = getSemanticVariableType(context, statement, statement.catchVariable);
                        context.registerVariable({
                            name: statement.catchVariable,
                            type: type ?? { kind: 'native', native: { kind: 'ptr', to: { kind: 'i8' } } as LLVMIRType },
                            mutable: true,
                            exported: false,
                        });
                    }
                    augmentResults(context, walker.llvmInferType(statement.catchBody as LocatedASTNode, context, walker));
                }
                finally
                {
                    context.exitScope(statement);
                }
            }
            if (statement.finallyBody)
                augmentResults(context, walker.llvmInferType(statement.finallyBody as LocatedASTNode, context, walker));
            return context;
        })
{
}
