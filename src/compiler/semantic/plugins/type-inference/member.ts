import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { MemberExpression } from '../../../../parser/expressions/member-expression.js';

import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { anyType, numberType, stringType, unknownType, type ClassType, type Type, type TypeReference } from './_types.js';
import { isAssignableTo, isImplicitlyConvertible } from './_type-match.js';
import type { SourceSpan } from '../../../../parser/types.js';
import { ArrayClassType, StringClassType, RegExpClassType } from './_types.js'
import type { ConstantExpression } from '../../../../parser/expressions/index.js';

export class TypeInferenceMemberExpressionWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<Type<any>>, LocatedASTNode, Located & MemberExpression<any, any, any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (expression: ExpressionLite | Statement): expression is Located & MemberExpression<any, any, any>
        {
            return 'type' in expression && expression.type === ExpressionType.MemberExpression;
        },
        function (
            expression: Located & MemberExpression<any, any, any>,
            context: TypeInferenceContext<Type<any>>,
            walker
        ): PipelineRunResult<Located & MemberExpression<any, any, any>>
        {
            let previous = expression.source as ExpressionLite as Located & ExpressionLite | undefined;
            if (previous)
            {
                const sourceResult = walker.inferType(expression.source as ExpressionLite as LocatedASTNode, context, walker)
                augmentResults(context, sourceResult);
                if (sourceResult.success)
                    previous = (sourceResult.output ?? expression.source) as Located & ExpressionLite | undefined;
            }
            augmentResults(context, walker.inferType(expression.member as ExpressionLite as LocatedASTNode, context, walker, previous));

            if (!expression.source)
                return context.reportUnrecoverableError('no source is defined', expression.loc);

            let sourceType = context.getType(expression.source);
            if (!sourceType)
                return context.reportUnrecoverableError('source type is not defined', expression.loc);

            switch (expression.member.type)
            {
                case ExpressionType.ConstantExpression: {
                    // `s[0]` on a string
                    if (typeof (expression.member as ConstantExpression<unknown>).value === 'number'
                        && ((sourceType.kind === 'primitive' && sourceType.name === 'string') || (sourceType.kind === 'class' && sourceType.name === 'String')
                            || (sourceType.kind === 'literal' && sourceType.parent.kind === 'primitive' && sourceType.parent.name === 'string')))
                    {
                        context.setType(expression, stringType);
                        break;
                    }
                    const sourceName = 'name' in expression.source && typeof expression.source.name === 'string'
                        ? expression.source.name
                        : undefined;
                    const className = sourceType.kind === 'class' || sourceType.kind === 'typeRef'
                        ? sourceType.name
                        : undefined;
                    const isStaticAccess = sourceName !== undefined
                        && (sourceName === className || sourceName === `#${className}`);
                    const expMemberType = TypeInferenceMemberExpressionWalkerPlugin.getMember(
                        sourceType,
                        (expression.member as ConstantExpression<string>).value,
                        context,
                        expression.loc,
                        isStaticAccess,
                    );
                    if (expMemberType)
                        context.setType(expression, expMemberType)
                    else
                        context.reportRecoverableError('Could not determine type of ' + expression);
                }
                    break;
                default:
                    // `s[i]` on a string is the one-character string
                    if ((sourceType.kind === 'primitive' && sourceType.name === 'string') || (sourceType.kind === 'class' && sourceType.name === 'String')
                        || (sourceType.kind === 'literal' && sourceType.parent.kind === 'primitive' && sourceType.parent.name === 'string'))
                    {
                        context.setType(expression, stringType);
                        break;
                    }
                    if (sourceType.kind == 'typeRef')
                        sourceType = context.resolveGeneric!(sourceType.base!, ...(sourceType.typeArgs ?? []));

                    if (sourceType.kind === 'class')
                    {
                        let current = sourceType;
                        const memberType = context.getType(expression.member)!;
                        do
                        {
                            // if (current.instanceType.kind === 'typeRef')
                            //     throw new Error('Not Implemented')
                            if (current.instanceType.indexSignature)
                            {
                                if (isAssignableTo(current.instanceType.indexSignature.keyType, memberType) ||
                                    isImplicitlyConvertible(current.instanceType.indexSignature.keyType, memberType)
                                )
                                {
                                    context.setType(expression, current.instanceType.indexSignature.valueType);
                                    break;
                                }
                            }

                            if (!current.superClass)
                            {
                                context.reportUnrecoverableError('Cannot set type', expression.loc);
                                break;
                            }

                            current = current.superClass as ClassType<any>;
                        }
                        while (true);
                    }
                    else if (sourceType.kind === 'native'
                        && typeof sourceType.native === 'object'
                        && sourceType.native !== null
                        && 'to' in sourceType.native)
                    {
                        context.setType(expression, anyType);
                    }
                    else
                        context.reportUnrecoverableError('Cannot set type', expression.loc);
                    break;
            }
            return context;
        })
{
    public static getMember(
        sourceType: Type<any> | undefined,
        member: string | number | Symbol,
        context: TypeInferenceContext<Type<any>>,
        loc: SourceSpan,
        isStaticAccess = false,
    ): Type<any> | undefined
    {
        if (!sourceType)
            return undefined;
        let result: Type<any> | undefined;
        switch (sourceType.kind)
        {
            case 'object':
                result = sourceType.properties.get(member)?.type;
                break;

            case 'native':
                if (sourceType.native.kind === 'struct')
                {
                    result = sourceType.native.fields.get(member)?.type;
                    if (!result)
                    {
                        context.reportRecoverableError(`cannot access ${String(member)} on native type (native types have a fixed layout)`, loc);
                        return undefined as unknown as Type<any>;
                    }
                }
                break;
            case 'function':
                break;
            case 'primitive':
                switch (sourceType.name)
                {
                    case 'string':
                        return TypeInferenceMemberExpressionWalkerPlugin.getMember(StringClassType, member, context, loc);
                    case 'regex':
                        return TypeInferenceMemberExpressionWalkerPlugin.getMember(RegExpClassType, member, context, loc);
                    case 'number':
                    case 'bigint':
                    case 'boolean':

                        break;
                    case 'undefined':
                    case 'void':
                    case 'null':
                    case 'unknown':
                        // `'kind' in x` narrowing is not modelled: a property of an unknown value is `any`
                        return anyType;
                    case 'never':
                        context.reportRecoverableError(`cannot access ${member} on ${sourceType.name}`, loc);
                        break;
                    case 'any':
                        return anyType;
                }
                break;

            case 'class':
                {
                    let currentType: ClassType<any> | TypeReference<any> | undefined = sourceType;
                    do
                    {
                        if (isStaticAccess)
                        {
                            const staticMember = currentType.staticType.properties.get(member);
                            if (staticMember)
                                return staticMember.type;
                        }

                        // if (currentType.instanceType.kind === 'typeRef')
                        //     throw new Error('Not Implemented')
                        const memberType = currentType.instanceType.properties.get(member);
                        if (memberType)
                            return memberType.type;

                        if (currentType.instanceType.indexSignature)
                            switch (typeof member)
                            {
                                case 'string':
                                    if (isAssignableTo(currentType.instanceType.indexSignature.keyType, StringClassType.instanceType))
                                        return currentType.instanceType.indexSignature!.valueType;
                                    break;
                                case 'number':
                                    if (isAssignableTo(currentType.instanceType.indexSignature.keyType, numberType))
                                        return currentType.instanceType.indexSignature!.valueType;
                                    break;
                                case 'symbol':
                                    throw new Error('Not implemented');
                                // if (isAssignableTo(currentType.instanceType.indexSignature.keyType, StringClassType.instanceType))
                                //     return currentType.instanceType.indexSignature!.valueType;
                            }
                        currentType = currentType.superClass;
                        if (currentType?.kind === 'typeRef')
                        {
                            currentType = context.resolveGeneric!(currentType.base!, ...(currentType.typeArgs ?? [])) as any;
                        }
                    }
                    while (currentType?.kind === 'class');
                    context.reportRecoverableError(`cannot access ${member} on ${sourceType?.name ?? 'unknown'}`, loc);
                    return undefined as unknown as Type<any>;
                }
            case 'union': {
                // non-strict null semantics: `x.y` on `T | undefined` is `T`'s member (what `map.get(k).y` relies on)
                const present = sourceType.members.filter(t => !(t.kind === 'primitive' && (t.name === 'undefined' || t.name === 'null')));
                if (present.length === 1 && present.length < sourceType.members.length)
                    return TypeInferenceMemberExpressionWalkerPlugin.getMember(present[0], member, context, loc, isStaticAccess);
                const membersMember = sourceType.members.map(t => TypeInferenceMemberExpressionWalkerPlugin.getMember(t, member, context, loc));
                if (!context.success)
                    return undefined;
                return { kind: 'union', members: membersMember as Type<any>[] }
            }
            case 'literal':
                // `'abc'.length`, `/a/.test(x)`: members come from the primitive the literal widens to
                return TypeInferenceMemberExpressionWalkerPlugin.getMember(sourceType.parent as Type<any>, member, context, loc, isStaticAccess);
            case 'typeParam':
            case 'generic':
            case 'intersection':
            case 'tuple':
                throw new Error('Not implemented ' + sourceType.kind);
            case 'enum': {
                const value = sourceType.members.get(String(member));
                if (value !== undefined)
                    return { kind: 'literal', parent: typeof value === 'string' ? stringType : numberType, value };
                break;
            }
            case 'typeRef': {
                if (sourceType.base)
                {
                    const resolvedType = context.resolveGeneric!(sourceType.base!, ...(sourceType.typeArgs ?? []));
                    return TypeInferenceMemberExpressionWalkerPlugin.getMember(resolvedType, member, context, loc, isStaticAccess);
                }

                let classType: Type<any> | undefined = sourceType.name === 'Array' ? ArrayClassType : context.lookupVariable(sourceType.name!)?.type;
                if (classType?.kind !== 'class')
                {
                    if (classType?.kind === 'typeRef')
                    {
                        if (classType.modulePath)
                        {
                            const mdule = context.modules.get(classType.modulePath!);
                            if (!mdule?.success || !mdule.output?.exports[classType.name!])
                            {
                                context.reportUnrecoverableError(`${classType.modulePath} does not export ${classType.name}`);
                                return unknownType;
                            }
                            let classType2 = mdule.output.exports[classType.name!];
                            if (classType2)
                            {
                                if (classType.typeArgs?.length)
                                    classType = context.resolveGeneric!(classType2, ...classType.typeArgs!);
                                else
                                    classType = classType2;

                            }
                        }
                    }
                    if (classType?.kind === 'typeRef' && classType.base?.kind === 'class')
                        classType = classType.base;
                    if (classType?.kind !== 'class' && classType?.kind !== 'enum' && classType?.kind !== 'object')
                    {
                        context.reportUnrecoverableError('No typeRef base specified', loc);
                        return unknownType;
                    }
                }

                // `Array<number>` named without a base: bind the class's type parameters to the reference's arguments
                if (classType?.kind === 'class' && classType.typeParams?.length && sourceType.typeArgs?.length)
                    classType = context.resolveGeneric!(classType, ...sourceType.typeArgs);

                return TypeInferenceMemberExpressionWalkerPlugin.getMember(classType, member, context, loc, isStaticAccess);
            }
        }

        if (result)
            return result;
        context.reportRecoverableError('could not determine type', loc);

        return unknownType;
    }
}
