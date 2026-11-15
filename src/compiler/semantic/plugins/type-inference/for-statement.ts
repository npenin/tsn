import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import type { ForStatement, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i64Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { ArrayClassType, stringType, undefinedType, unknownType, type Type, type UnionType } from './_types.js';
import { excludeFromUnion, isAssignableTo, isImplicitlyConvertible, typesEqual } from './_type-match.js';
import { CallExpression, ConstantExpression, type ParameterExpression } from '../../../../parser/expressions/index.js';

export class TypeInferenceForStatementWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ForStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>
        ('inferType', function (expression: LocatedASTNode): expression is Located & ForStatement
        {
            return 'statementKind' in expression && expression.statementKind === 'for';
        },
            function (
                this: TypeInferenceForStatementWalkerPlugin,
                statement: Located & (ForStatement),
                context: TypeInferenceContext<any>,
                walker: TypeInferenceAnalyzer<any>
            )
            {
                switch (statement.loopType)
                {
                    case 'for-in':
                        {
                            augmentResults(context, walker.inferType(statement.object, context, walker));
                            const objectType = context.getType(statement.object)!;
                            if (!objectType)
                                return context.reportRecoverableError('unable to determine type', (statement.object as unknown as Located).loc);
                            const keyType = objectType.kind === 'object' ? objectType.indexSignature ? objectType.indexSignature.keyType : { kind: 'union', members: Array.from(objectType.properties.keys().map(s => ({ kind: 'literal', value: s }))) } as UnionType<any> : stringType;

                            context.enterScope(statement);
                            try
                            {
                                if (typeof statement.variable === 'string')
                                    context.registerVariable({
                                        name: statement.variable,
                                        type: keyType,
                                        mutable: true,
                                        exported: false,
                                    });
                                else
                                {
                                    if (statement.variable.newType === '[')
                                    {
                                        if (typesEqual(ArrayClassType, keyType) || isAssignableTo(ArrayClassType, keyType) || isImplicitlyConvertible(ArrayClassType, keyType))
                                        {
                                            for (const element of statement.variable.init)
                                                context.registerVariable({
                                                    name: (element!.source as ParameterExpression<any>).name,
                                                    type: keyType,
                                                    mutable: false,
                                                    exported: false,
                                                });
                                        }

                                    }
                                }
                                augmentResults(context, walker.inferType(statement.body, context, walker));
                            } finally
                            {
                                context.exitScope(statement);
                            }
                            return context;
                        }
                    case 'for-of':
                        {
                            const iterableResult = walker.inferType(statement.iterable, context, walker);
                            augmentResults(context, iterableResult);
                            // operators with a `replace` (`a ?? b`) hand back a new node: it owns the type
                            if (iterableResult.output && iterableResult.output !== (statement.iterable as unknown))
                                (statement as { iterable: unknown }).iterable = iterableResult.output;
                            let rawIterableType = context.getType(statement.iterable);
                            // `for (const [k, v] of map)` / `for (const x of set)`: iterating a collection is iterating `entries()` / `values()`
                            const collectionName = rawIterableType?.kind === 'class' ? rawIterableType.name
                                : rawIterableType?.kind === 'typeRef' ? (rawIterableType.base?.kind === 'class' ? rawIterableType.base.name : rawIterableType.name)
                                    : undefined;
                            if (collectionName === 'Map' || collectionName === 'Set')
                            {
                                const loc = (statement.iterable as unknown as Located).loc;
                                const call = Object.assign(new CallExpression(statement.iterable as never, Object.assign(new ConstantExpression(collectionName === 'Map' ? 'entries' : 'values'), { loc }) as never, [], false), { loc });
                                const converted = walker.inferType(call as unknown as LocatedASTNode, context, walker);
                                augmentResults(context, converted);
                                (statement as { iterable: unknown }).iterable = converted.output ?? call;
                                rawIterableType = context.getType(statement.iterable);
                            }
                            if (!rawIterableType)
                                return context.reportRecoverableError('unable to determine the type of the iterated expression', (statement.iterable as unknown as Located).loc);
                            const iterableType = context.resolveGeneric!(rawIterableType);

                            let elementType = iterableType.kind === 'typeRef' && !iterableType.base && iterableType.name === 'Array' && iterableType.typeArgs?.[0] ? iterableType.typeArgs[0] as Type<any> : iterableType.kind === 'class' ? iterableType.instanceType.indexSignature ? excludeFromUnion(iterableType.instanceType.indexSignature.valueType, undefinedType) : { kind: 'union', members: Array.from(iterableType.instanceType.properties.values().map(s => s.type)) } as UnionType<any> : unknownType;

                            if (elementType.kind === 'typeRef')
                                elementType = context.lookupVariable(elementType.name!)?.type ?? elementType;

                            context.enterScope(statement);
                            try
                            {
                                if (typeof statement.variable === 'string')
                                    context.registerVariable({
                                        name: statement.variable,
                                        type: elementType,
                                        mutable: true,
                                        exported: false,
                                    });
                                else
                                {
                                    if (statement.variable.newType === '[')
                                    {
                                        if (typesEqual(ArrayClassType, elementType) || isAssignableTo(ArrayClassType, elementType) || isImplicitlyConvertible(ArrayClassType, elementType))
                                        {
                                            for (const element of statement.variable.init)
                                                context.registerVariable({
                                                    name: (element!.source as ParameterExpression<any>).name,
                                                    type: elementType,
                                                    mutable: false,
                                                    exported: false,
                                                });
                                        }

                                    }
                                }
                                augmentResults(context, walker.inferType(statement.body, context, walker));
                            } finally
                            {
                                context.exitScope(statement);
                            }
                            return context;
                        }
                    case 'traditional':
                    default:

                        if (statement.initializer)
                        {
                            const initResult = walker.inferType(statement.initializer, context, walker);
                            augmentResults(context, initResult);
                            if (initResult.success && initResult.output)
                                statement.initializer = initResult.output as Located & Statement | undefined;
                        }
                        if (statement.condition)
                        {
                            const conditionResult = walker.inferType(statement.condition, context, walker);
                            augmentResults(context, conditionResult);
                            if (conditionResult.success && conditionResult.output)
                                statement.condition = conditionResult.output as Located & ExpressionLite | undefined;
                        }
                        if (statement.increment)
                        {
                            const incrementResult = walker.inferType(statement.increment, context, walker);
                            augmentResults(context, incrementResult);
                            if (incrementResult.success && incrementResult.output)
                                statement.increment = incrementResult.output as Located & ExpressionLite | undefined;
                        }
                        const bodyResult = walker.inferType(statement.body, context, walker);
                        augmentResults(context, bodyResult);
                        if (bodyResult.success && bodyResult.output)
                            statement.body = bodyResult.output as Located & Statement;

                        return context;
                }
            }
        )
{
}
