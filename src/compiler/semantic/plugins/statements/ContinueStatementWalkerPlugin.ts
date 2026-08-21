import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ContinueStatement, Statement } from '../../../../parser/statements/index.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';

export class ContinueStatementWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ContinueStatement>
{
    readonly phases = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ContinueStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'continue';
    }

    walk(_statement: ContinueStatement, _context: PipelineContext<any>): PipelineRunResult<any>
    {
        return _context;
    }
}
