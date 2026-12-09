import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ExpressionStatement } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { TypeInferenceAnalyzer, TypeInferenceContext } from '../type-inference.js';

/**
 * Infers the statement's expression and keeps the node inference returns.
 * Operators with a `replace` hook (e.g. `x++` → `x = x + 1`) desugar into a new
 * node; without this plugin the generic walk would discard it.
 */
export class TypeInferenceExpressionStatementWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ExpressionStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        (node: LocatedASTNode): node is Located & ExpressionStatement =>
            'statementKind' in node && node.statementKind === 'expression',
        function (
            statement: Located & ExpressionStatement,
            context: TypeInferenceContext<any>,
            walker: TypeInferenceAnalyzer<any>
        ): PipelineRunResult<LocatedASTNode>
        {
            const result = walker.inferType(statement.expression as LocatedASTNode, context, walker);
            augmentResults(context, result);
            if (result.success && result.output && 'type' in result.output)
                (statement as { expression: ExpressionLite }).expression = result.output as ExpressionLite;
            return context.pass(statement);
        })
{ }
