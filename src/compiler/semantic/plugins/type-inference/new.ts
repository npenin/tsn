import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';

import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { ArrayClassType, neverType, undefinedType, unknownType, type Type } from './_types.js';
import type { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { resolveNamed } from './interface.js';
import { isAssignableTo } from './_type-match.js';
import type { ParameterExpression } from '../../../../parser/expressions/index.js';

export class TypeInferenceNewExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & NewExpression<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: LocatedASTNode): expression is Located & NewExpression<any>
        {
            return 'type' in expression && expression.type === ExpressionType.NewExpression;
        },

        function (
            expression: Located & NewExpression<any>,
            context: TypeInferenceContext<any>,
            walker
        )
        {
            for (const initExpr of expression.init)
            {
                const inferred = walker.inferType(initExpr.source as ExpressionLite as LocatedASTNode, context, walker);
                augmentResults(context, inferred);
                // operators with a `replace` hook (`as`, `??`, `x++`) hand back a new node
                if (inferred.output && inferred.output !== (initExpr.source as unknown))
                    (initExpr as { source: unknown }).source = inferred.output;
                if (!context.success)
                    return context;
            }

            if (expression.newType == '{')
                context.setType(expression, {
                    kind: 'object',
                    callSignatures: [],
                    indexSignature: undefined,
                    properties: (() =>
                    {
                        const properties = new Map<string | number | Symbol, { optional: boolean; type: Type<any>; readonly: boolean }>();
                        for (const m of expression.init)
                        {
                            const sourceType = context.getType(m.source);
                            // `{ ...other, y: 2 }`: the properties of `other` come first
                            if ((m.source as { type?: string }).type === 'spread')
                            {
                                let spread = sourceType;
                                if (spread?.kind === 'typeRef')
                                    spread = resolveNamed(context, spread) ?? spread;
                                if (spread?.kind === 'class')
                                    spread = spread.instanceType;
                                if (spread?.kind === 'object')
                                    for (const [name, descriptor] of spread.properties)
                                        properties.set(name, descriptor);
                                continue;
                            }
                            if (!sourceType)
                                context.reportRecoverableError('unable to determine type', (m.source as unknown as Located).loc);
                            properties.set((m.member as ParameterExpression<any>).name, {
                                optional: !!sourceType && isAssignableTo(sourceType, undefinedType),
                                // `{ x: 1 }` has `x: number`, not the literal type 1
                                type: sourceType?.kind === 'literal' && !(m.source as { asConst?: boolean }).asConst ? sourceType.parent as Type<any> : sourceType ?? unknownType,
                                readonly: false
                            });
                        }
                        return properties;
                    })()
                });
            else if (expression.newType === '[')
            {
                const subTypes = expression.init.map(e => walker.inferType(e.source as unknown as Located & ExpressionLite, context, walker));
                const distinctSubTypes: Type<any>[] = [];
                for (let subTypeIdx = 0; subTypeIdx < subTypes.length; subTypeIdx++)
                {
                    augmentResults(context, subTypes[subTypeIdx]);
                    if (subTypes[subTypeIdx]!.success)
                    {
                        if (subTypes[subTypeIdx]?.output)
                            expression.init[subTypeIdx] = subTypes[subTypeIdx]!.output as any;
                        let expType = context.getType(expression.init[subTypeIdx]!.source);
                        // `[...xs, 1]`: a spread contributes the element type of `xs`
                        if ((expression.init[subTypeIdx]!.source as { type?: string }).type === 'spread' && expType?.kind === 'typeRef' && expType.typeArgs?.[0])
                            expType = expType.typeArgs[0] as Type<any>;
                        // `[1, 2]` is `number[]`: literal element types widen
                        if (expType?.kind === 'literal')
                            expType = expType.parent as Type<any>;
                        const widened = expType;
                        if (widened && !distinctSubTypes.some(existing => existing === widened || (existing.kind === 'primitive' && widened.kind === 'primitive' && existing.name === widened.name)))
                            distinctSubTypes.push(widened);
                        else
                            debugger;
                    }
                }
                switch (distinctSubTypes.length)
                {
                    case 0:
                        context.setType(expression, { kind: 'typeRef', name: 'never[]', base: ArrayClassType, typeArgs: [neverType] })
                        break;
                    default:
                        context.setType(expression, {
                            kind: 'typeRef',
                            name: 'Array',
                            base: ArrayClassType,
                            typeArgs: [distinctSubTypes.length === 1
                                ? distinctSubTypes[0]!
                                : { kind: 'union', members: distinctSubTypes }]
                        });
                        break;
                }
            }
            return context;
        }
    )
{ }
