import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { BreakStatement, Statement } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class BreakStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, BreakStatement>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is BreakStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'break';
    }

    walk(_statement: BreakStatement, _context: PipelineContext<any>): PipelineRunResult<any>
    {
        return _context;
    }
}
