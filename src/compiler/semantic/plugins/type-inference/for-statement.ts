import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import type { ForStatement, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i64Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { stringType, undefinedType, unknownType, type Type, type UnionType } from './_types.js';
import { excludeFromUnion } from './_narrowing.js';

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
                                context.registerVariable({
                                    name: statement.variable,
                                    type: keyType,
                                    mutable: true,
                                    exported: false,
                                });
                                augmentResults(context, walker.inferType(statement.body, context, walker));
                            } finally
                            {
                                context.exitScope(statement);
                            }
                            return context;
                        }
                    case 'for-of':
                        {
                            augmentResults(context, walker.inferType(statement.iterable, context, walker));
                            const iterableType = context.resolveGeneric!(context.getType(statement.iterable)!);

                            let elementType = iterableType.kind === 'class' ? iterableType.instanceType.indexSignature ? excludeFromUnion(iterableType.instanceType.indexSignature.valueType, undefinedType) : { kind: 'union', members: Array.from(iterableType.instanceType.properties.values().map(s => s.type)) } as UnionType<any> : unknownType;

                            if (elementType.kind === 'typeRef')
                                elementType = context.lookupVariable(elementType.name)!.type;

                            context.enterScope(statement);
                            try
                            {
                                context.registerVariable({
                                    name: statement.variable,
                                    type: elementType,
                                    mutable: true,
                                    exported: false,
                                });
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
