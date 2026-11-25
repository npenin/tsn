import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { MemberExpression } from '../../../../parser/expressions/member-expression.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import type { LLVMIRStructType, LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { i8Type } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { getActiveSemanticVariableType, getInferredLLVMType, getSemanticType, lookupProperty, lowerSemanticType } from './inferred-type.js';

export class LLVMTypeInferenceMemberExpressionWalkerPlugin

    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & MemberExpression<any, any, any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: ExpressionLite | Statement): expression is Located & MemberExpression<any, any, any>
        {
            return 'type' in expression && expression.type === ExpressionType.MemberExpression;
        },
        function (
            expression: MemberExpression<any, any, any>,
            context: LLVMTypeInferenceContext,
            walker: LLVMTypeInferenceAnalyzer
        )
        {
            if (expression.source)
                augmentResults(context, walker.llvmInferType(expression.source as ExpressionLite as LocatedASTNode, context, walker));
            augmentResults(context, walker.llvmInferType(expression.member as ExpressionLite as LocatedASTNode, context, walker));

            const sourceNameValue = (expression.source as { name?: unknown }).name;
            let sourceType = getSemanticType(context, expression.source);
            if (typeof sourceNameValue === 'string')
                sourceType = getActiveSemanticVariableType(context, sourceNameValue) ?? sourceType;

            let semanticMemberType: Type<LLVMIRType> | undefined;
            const semanticTypeArgs = sourceType?.kind === 'typeRef' ? sourceType.typeArgs : undefined;
            while (sourceType?.kind === 'typeRef' && sourceType.base)
                sourceType = sourceType.base;

            // `a as A & { x?: T }`: the member is looked up in each part
            if (sourceType?.kind === 'intersection' && expression.member.type === ExpressionType.ConstantExpression)
            {
                const wanted = (expression.member as ConstantExpression<string | number>).value;
                for (const part of sourceType.members)
                {
                    let resolvedPart: Type<LLVMIRType> | undefined = part;
                    while (resolvedPart?.kind === 'typeRef' && resolvedPart.base)
                        resolvedPart = resolvedPart.base;
                    const found = resolvedPart?.kind === 'object' ? resolvedPart.properties.get(wanted)?.type
                        : resolvedPart?.kind === 'class' && resolvedPart.instanceType.kind === 'object' ? resolvedPart.instanceType.properties.get(wanted)?.type
                            : undefined;
                    if (found)
                    {
                        semanticMemberType = found;
                        break;
                    }
                }
            }
            if (expression.member.type === ExpressionType.ConstantExpression)
            {
                const memberName = (expression.member as ConstantExpression<string | number>).value;
                if (sourceType?.kind === 'class' && sourceType.instanceType.kind === 'object')
                    semanticMemberType = sourceType.instanceType.properties.get(memberName)?.type;
                else if (sourceType?.kind === 'object')
                    // a constant key that is not a declared property reads through the index signature (`t["a"]` on `{ [key: string]: unknown }`)
                    semanticMemberType = sourceType.properties.get(memberName)?.type ?? sourceType.indexSignature?.valueType;
                else if (sourceType?.kind === 'native')
                    semanticMemberType = (sourceType.native as LLVMIRStructType).fields.get(String(memberName))
                        ? { kind: 'native', native: (sourceType.native as LLVMIRStructType).fields.get(String(memberName))! }
                        : undefined;
            }
            else if (sourceType?.kind === 'class' && sourceType.instanceType.kind === 'object')
            {
                semanticMemberType = sourceType.instanceType.indexSignature?.valueType
                    ?? semanticTypeArgs?.[0]
                    ?? (sourceType.superClass?.kind === 'typeRef'
                        && sourceType.superClass.base?.kind === 'class'
                        && sourceType.superClass.base.instanceType.kind === 'object'
                        ? sourceType.superClass.base.instanceType.indexSignature?.valueType
                        : undefined);
            }
            else if (sourceType?.kind === 'object')
            {
                semanticMemberType = sourceType.indexSignature?.valueType;
            }

            const llvmSourceType = getInferredLLVMType(context, expression.source);
            if (!semanticMemberType)
            {
                const memberName = expression.member.type === ExpressionType.ConstantExpression
                    ? (expression.member as ConstantExpression<string | number>).value
                    : undefined;
                const isIndexAccess = typeof memberName === 'number' || memberName === undefined;
                if (llvmSourceType?.kind === 'native')
                {
                    if (llvmSourceType.native.kind === 'ptr' && llvmSourceType.native.to.kind === 'struct')
                    {
                        const sourceClassName = llvmSourceType.native.to.name.replace(/^class\./, '');
                        for (let i = context.scopeStack.length - 1; i >= 0 && !semanticMemberType; i--)
                        {
                            const classInfo = context.scopeStack[i]!.types.get(sourceClassName);
                            if (classInfo?.type.kind === 'object')
                            {
                                let declared: Type<LLVMIRType> | undefined = undefined;
                                if (typeof memberName === 'string')
                                    declared = lookupProperty(classInfo.type, memberName);
                                if (!declared && isIndexAccess)
                                    declared = classInfo.type.indexSignature?.valueType;
                                semanticMemberType = declared;
                            }
                        }

                    }
                    if (!semanticMemberType && isIndexAccess && llvmSourceType.native.kind === 'array')
                    {
                        semanticMemberType = { kind: 'native', native: llvmSourceType.native.elementType };
                    }
                    else if (!semanticMemberType
                        && isIndexAccess
                        && llvmSourceType.native.kind === 'ptr'
                        && llvmSourceType.native.to.kind === 'array')
                    {
                        semanticMemberType = { kind: 'native', native: llvmSourceType.native.to.elementType };
                    }
                    else if (!semanticMemberType
                        && isIndexAccess
                        && llvmSourceType.native.kind === 'ptr'
                        && llvmSourceType.native.to.kind !== 'struct')
                    {
                        semanticMemberType = { kind: 'native', native: llvmSourceType.native.to };
                    }
                    else if (!semanticMemberType && isIndexAccess)
                    {
                        semanticMemberType = llvmSourceType;
                    }
                }
            }

            const memberName = expression.member.type === ExpressionType.ConstantExpression
                ? (expression.member as ConstantExpression<string | number>).value
                : undefined;
            const isIndexAccess = typeof memberName !== 'string';
            const isOpaquePointerIndex = isIndexAccess
                && llvmSourceType?.kind === 'native'
                && llvmSourceType.native.kind === 'ptr'
                && llvmSourceType.native.to.kind === 'opaque';
            const inferredType = isOpaquePointerIndex
                ? { kind: 'native' as const, native: i8Type }
                : getInferredLLVMType(context, expression)
                ?? (semanticMemberType ? lowerSemanticType(semanticMemberType, context) : undefined);
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for member expression', expression.loc);
            context.setType(expression, inferredType);
            return context;
        })
{

}
