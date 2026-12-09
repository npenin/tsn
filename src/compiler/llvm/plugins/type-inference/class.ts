import { classStructName } from '../../../semantic/plugins/type-inference/_inheritance.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { LLVMTypeInferenceAnalyzer } from '../type-inference.js';
import { llvmVoidType, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ClassDeclaration, ClassMethod, ClassProperty, Statement } from '../../../../parser/statements/index.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { BuiltInTypes, type Type } from '../../../semantic/plugins/type-inference/_types.js';
import { getInferredLLVMType, getSemanticVariableType, lowerSemanticType } from './inferred-type.js';

export class LLVMTypeInferenceClassDeclarationPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ClassDeclaration<LLVMIRType>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & ClassDeclaration<LLVMIRType>
        {
            // classes carrying extension-defined modifiers (e.g. `native`) are handled by the extension that registered them
            return 'statementKind' in expression && expression.statementKind === 'class-declaration';
        },

        inferClassDeclarationLLVMTypes)
{

}

export function inferClassDeclarationLLVMTypes(
    classDecl: Located & ClassDeclaration<LLVMIRType>,
    context: LLVMTypeInferenceContext,
    composer: LLVMTypeInferenceAnalyzer
): PipelineRunResult<any>
{
    // `class D extends makeBase(..)`: the call (and the lambdas among its arguments) is evaluated when the prototype is created
    const baseCall = classDecl.extends as unknown as (Located & { type?: string }) | undefined;
    if (baseCall?.type === 'call')
        augmentResults(context, composer.llvmInferType(baseCall as LocatedASTNode, context, composer));
    for (const prop of classDecl.properties)
    {
        augmentResults(context, composer.llvmInferType(prop as Located & ClassProperty<LLVMIRType>, context, composer))
        let propType = getInferredLLVMType(context, prop)
            ?? (prop.type ? lowerSemanticType(prop.type, context) : undefined)
            ?? prop.type!;
        prop.type = propType;
        if (propType.kind === 'typeRef')
        {
            const builtInType = BuiltInTypes[propType.name as keyof typeof BuiltInTypes] as Type<LLVMIRType> | undefined;
            if (builtInType)
            {
                const resolvedType = builtInType.kind === 'typeRef' && builtInType.base ? builtInType.base : builtInType;
                const llvmType = lowerSemanticType(resolvedType, context);
                if (llvmType)
                {
                    propType = llvmType;
                    prop.type = propType;
                }
            }
        }

        if (propType.kind !== 'native')
            return context.reportRecoverableError(`Cannot lower property '${prop.name}' type '${propType.kind}' to LLVM`, prop.loc);

    }

    context.currentScope.types.set(classDecl.name, {
        name: classDecl.name,
        type: {
            kind: 'object',
            properties: new Map(classDecl.properties.map(prop => [prop.name, {
                type: prop.type!,
                optional: false,
                readonly: !!prop.readonly,
            }])),
            callSignatures: [],
            indexSignature: undefined,
        },
    });

    // for (const referencedClass of referencedClassNames)
    // {
    //     const opaqueDecl = `%class.${referencedClass} = type opaque`;
    //     if (!opaqueClassTypes.has(opaqueDecl))
    //     {
    //         context.module?.globals.push({
    //             kind: 'global',
    //             name: `%class.${referencedClass}`,
    //             type: { kind: 'opaque' }
    //         });
    //         opaqueClassTypes.add(opaqueDecl);
    //     }
    // }

    // const llvmFieldTypes = classDecl.properties
    //     .map(prop => prop.type?.internalType!)

    // const structType = `%class.${classDecl.name} = type { ${llvmFieldTypes} }`;
    // context.module?.globals.push({
    //     kind: 'global',
    //     name: `%class.${classDecl.name}`,
    //     type: { kind: 'type', fields: llvmFieldTypes }
    // });

    // context.registerClassFields(classDecl.name, classDecl.properties.map(prop => ({
    //     name: prop.name,
    //     type: prop.type?.internalType!
    // })));

    if (classDecl.constructor)
    {
        context.enterScope(classDecl.constructor);
        try
        {
            context.registerVariable({
                name: 'this',
                type: { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: classStructName(classDecl.name), fields: new Map() } } },
                mutable: false,
                exported: false,
            });
            for (const param of classDecl.constructor.parameters)
            {
                if (typeof param.name !== 'string')
                    return context.reportRecoverableError('Destructured class constructor parameters are not supported', param.loc);
                const paramType = getSemanticVariableType(context, classDecl.constructor, param.name) ?? param.declaredType;
                if (!paramType)
                    return context.reportRecoverableError(`Could not infer type for constructor parameter '${param.name}'`, param.loc);
                context.registerVariable({
                    name: param.name,
                    type: paramType,
                    mutable: !!param.mutable,
                    exported: false,
                    isParameter: true,
                });
            }
            augmentResults(context, composer.llvmInferType(classDecl.constructor as Located & ClassMethod<LLVMIRType>, context, composer))
        }
        finally
        {
            context.exitScope(classDecl.constructor);
        }

        context.setType(classDecl.constructor, { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: classStructName(classDecl.name), fields: new Map() } } });
    }

    for (const method of classDecl.methods)
    {
        context.enterScope(method);
        try
        {
            context.registerVariable({
                name: 'this',
                type: { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: classStructName(classDecl.name), fields: new Map() } } },
                mutable: false,
                exported: false,
            });
            for (const param of method.parameters)
            {
                if (typeof param.name !== 'string')
                    return context.reportRecoverableError('Destructured class method parameters are not supported', param.loc);
                const paramType = getSemanticVariableType(context, method, param.name) ?? param.declaredType;
                if (!paramType)
                    return context.reportRecoverableError(`Could not infer type for method parameter '${param.name}'`, param.loc);
                context.registerVariable({
                    name: param.name,
                    type: paramType,
                    mutable: !!param.mutable,
                    exported: false,
                    isParameter: true,
                });
            }
            augmentResults(context, composer.llvmInferType(method, context, composer))
        }
        finally
        {
            context.exitScope(method);
        }
    }
    return context;
}
