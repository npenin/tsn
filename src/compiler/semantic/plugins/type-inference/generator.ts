/**
 * Typing of generators: what `yield` hands out, and the shape of the object a `function*` call returns.
 */
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { YieldStatement } from '../../../plugins/statements/yield-statement.js';
import type { TypeInferenceAnalyzer, TypeInferenceContext } from '../type-inference.js';
import { widen } from './_narrowing.js';
import { typesEqual } from './_type-match.js';
import { anyType, type Type } from './_types.js';

export class TypeInferenceYieldStatementWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & YieldStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (node: LocatedASTNode): node is Located & YieldStatement
        {
            return 'statementKind' in node && node.statementKind === 'yield';
        },
        function (statement: Located & YieldStatement, context: TypeInferenceContext<any>, walker: TypeInferenceAnalyzer<any>)
        {
            const value = walker.inferType(statement.value as unknown as LocatedASTNode, context, walker);
            augmentResults(context, value);
            if (value.success && value.output)
                statement.value = value.output as unknown as ExpressionLite;
            const frame = context.functionStack?.at(-1) as { isGenerator?: boolean; yields?: Type<any>[] } | undefined;
            if (!frame?.isGenerator)
                return context.reportRecoverableError("'yield' can only be used in a 'function*'", statement.loc) as never;
            const type = widen(context.getType(statement.value));
            if (type)
                frame.yields!.push(type.kind === 'literal' ? type.parent as Type<any> : type);
            return context;
        })
{
}

export function generatorClassName(functionName: string): string
{
    return `__Gen_${functionName}`;
}

/** the element type of a generator: what all its `yield`s share, `any` when they differ */
export function yieldedType(yields: Type<any>[]): Type<any>
{
    const first = yields[0];
    return first && yields.every(type => type === first || typesEqual(type, first)) ? first : anyType as Type<any>;
}

