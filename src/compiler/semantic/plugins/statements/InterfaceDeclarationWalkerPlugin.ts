import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { InterfaceDeclaration } from '../../../plugins/statements/interface-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class InterfaceDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, InterfaceDeclaration<any>>
{
    can_walk(expression: ExpressionLite | Statement): expression is InterfaceDeclaration<any>
    {
        return 'statementKind' in expression && expression.statementKind === 'interface-declaration';
    }

    walk(statement: InterfaceDeclaration<any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        for (const member of [...statement.properties, ...statement.methods])
        {
            if (member)
                augmentResults(context, composer.walk(member, context, composer));
        }
        return context;
    }
}
