import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ClassAccessor, ClassProperty, Statement } from '../../../../parser/statements/index.js';
import { type AnalysisResult } from '../../../../shared/SemanticAnalyzer.js';
import type { ClassDeclaration } from '../../../plugins/statements/class-declaration.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type } from '../type-inference/_types.js';

export class ClassDeclarationWalkerPlugin
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ClassDeclaration<any>>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ClassDeclaration<any>
    {
        return 'statementKind' in expression && expression.statementKind === 'class-declaration';
    }

    walk(statement: ClassDeclaration<any>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        for (const member of [statement.constructor, ...statement.properties, ...statement.methods, ...statement.accessors])
        {
            if (member)
                augmentResults(context, composer.walk(member, context, composer));
        }
        return context;
    }
}

export class ClassPropertyWalkerPlugin<TType>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ClassProperty<any>>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ClassProperty<any>
    {
        return 'statementKind' in expression && expression.statementKind === 'class-property';
    }

    walk(statement: ClassProperty<Type<TType>>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        // if (statement.type)
        //     return augmentResults(context, composer.walk(statement.type, context, composer));
        if (statement.initializer)
            return augmentResults(context, composer.walk(statement.initializer, context, composer));

        return context;
    }
}

export class ClassAccessorWalkerPlugin<TType, TContext extends AnalysisResult>
    implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ClassAccessor<TType>>
{
    readonly pluginTypes = ['walker'] as const;

    can_walk(expression: ExpressionLite | Statement): expression is ClassAccessor<TType>
    {
        return 'statementKind' in expression && expression.statementKind === 'class-accessor';
    }

    walk(statement: ClassAccessor<TType>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        // if (statement.type)
        //     augmentResults(context, composer.walk(statement.type, context, composer));

        if (context.success)
            return augmentResults(context, composer.walk(statement.body, context, composer));

        return context;
    }
}
