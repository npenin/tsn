import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement, Program } from '../../../../parser/statements/index.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class ProgramWalkerPlugin
    implements NoPhaseSupport<LocatedASTNode, any, PipelineContext<any>, Located & Program>
{
    can_walk(expression: LocatedASTNode): expression is Located & Program
    {
        return 'statementKind' in expression && expression.statementKind === 'program';
    }

    walk(statement: Located & Program, context: PipelineContext<any>, composer: NoPhaseSupport<LocatedASTNode>): PipelineRunResult
    {
        for (const stmt of statement.statements)
        {
            augmentResults(context, composer.walk(stmt as LocatedASTNode, context, composer));
        }

        return context;
    }
}
