import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { TryStatement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { unknownType, type Type } from './_types.js';

/** `try { } catch (e) { } finally { }`: `e` is an `Error` (when that class is in scope), else unknown */
export class TypeInferenceTryStatementPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & TryStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (node: LocatedASTNode): node is Located & TryStatement
        {
            return 'statementKind' in node && node.statementKind === 'try';
        },
        function (statement, context, walker)
        {
            augmentResults(context, walker.inferType(statement.body as LocatedASTNode, context, walker));
            if (statement.catchBody)
            {
                context.enterScope(statement);
                try
                {
                    if (statement.catchVariable)
                        context.registerVariable({
                            name: statement.catchVariable,
                            type: (context.lookupVariable('Error')?.type ?? unknownType) as Type<any>,
                            mutable: true,
                            exported: false,
                        });
                    augmentResults(context, walker.inferType(statement.catchBody as LocatedASTNode, context, walker));
                }
                finally
                {
                    context.exitScope(statement);
                }
            }
            if (statement.finallyBody)
                augmentResults(context, walker.inferType(statement.finallyBody as LocatedASTNode, context, walker));
            return context;
        })
{
}
