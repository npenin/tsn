import type { ExpressionLite } from "../../../../parser/expressions/expression.js";
import type { Statement } from "../../../../parser/statements/index.js";
import { type AnalysisResult } from "../../../../shared/SemanticAnalyzer.js";
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../../pipeline/types.js';
import { augmentResults } from "../../../../pipeline/runner.js";
import type { TypeExpression } from "../../../../parser/types.js";
import type { Type, UnionType } from "../type-inference/_types.js";

// export class TypeExpressionWalkerPlugin<TType>
//     implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, TypeExpression<TType>>
// {
//     constructor(private readonly typeKind: TypeKind) { }

//     readonly phases = ['walker'] as const;

//     can_walk(expression: ExpressionLite | Statement): expression is TypeExpression<TType>
//     {
//         return 'type' in expression && expression.type === 'type-expression' && (expression as TypeExpression<TType>).kind === this.typeKind;
//     }

//     walk(expression: TypeExpression<TType>, context: PipelineContext<any>): PipelineRunResult<any>
//     {
//         return context;
//     }
// }

// export class UnionTypeExpressionWalkerPlugin<NativeKind, TContext extends AnalysisResult>
//     implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, TypeExpression<Type<NativeKind>>>
// {
//     readonly phases = ['walker'] as const;

//     can_walk(expression: ExpressionLite | Statement): expression is TypeExpression<UnionType<NativeKind>>
//     {
//         return 'type' in expression && expression.type === 'type-expression' && (expression as TypeExpression<Type<NativeKind>>).internalType.kind === 'union';
//     }

//     walk(expression: TypeExpression<UnionType<NativeKind>>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
//     {
//         for (const memberType of expression.internalType.members)
//         {
//             augmentResults(context, composer.walk(memberType, context, composer));
//         }
//         return context;
//     }
// }

// export class ArrayTypeExpressionWalkerPlugin<TType, TContext extends AnalysisResult>
//     implements NoPhaseSupport<ExpressionLite | Statement, any, PipelineContext<any>, ArrayType<TType>>
// {
//     readonly phases = ['walker'] as const;

//     can_walk(expression: ExpressionLite | Statement): expression is ArrayType<TType>
//     {
//         return 'type' in expression && expression.type === 'type-expression' && (expression as TypeExpression<TType>).kind === 'array';
//     }

//     walk(expression: ArrayType<TType>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
//     {
//         return augmentResults(context, composer.walk(expression.elementType, context, composer));
//     }
// }