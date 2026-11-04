/**
 * Native Class Extension
 *
 * Adds the `native` class modifier:
 *
 *     native class Vec { public x: u32; public y: u32; }
 *
 * A native class is a fixed-layout LLVM struct: it has no expando, no index
 * signature and no prototype. Its inferred type is a `NativeType` wrapping an
 * LLVM struct rather than a `ClassType`.
 *
 * Everything lives in this extension. The core only provides generic hooks:
 *  - `Parser.classModifiers` (extra modifiers accepted before `class`)
 *  - `Modifiers.custom` (the extra modifiers found on a declaration)
 *  - core class walkers decline declarations that carry `modifiers.custom`.
 */

import type { Extension } from '../shared/extension-loader.js';
import type { LLVMIRStructType, LLVMIRType } from '../llvm-adapter/llvm-ir-ast.js';
import type { ParseContext, Parser, StringCursor } from '../parser/parser.js';
import type { ExpressionLite } from '../parser/expressions/expression.js';
import type { ClassDeclaration, ClassMethod, ClassProperty, Statement } from '../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../shared/extensions.js';

import { extendWalker } from '../pipeline/types.js';
import { augmentResults } from '../pipeline/runner.js';
import type { TypeInferenceAnalyzer, TypeInferenceContext } from '../compiler/semantic/plugins/type-inference.js';
import type { NativeType, PropertyDescriptor, Type } from '../compiler/semantic/plugins/type-inference/_types.js';
import { inferClassDeclarationLLVMTypes } from '../compiler/llvm/plugins/type-inference/class.js';
import type { LLVMTypeInferenceContext } from '../compiler/llvm/emit-plugin.js';
import type { TypeInferenceAnalyzer as LLVMTypeInferenceAnalyzer } from '../compiler/llvm/plugins/type-inference.js';
import { ClassDeclarationEmitPlugin } from '../compiler/llvm/plugins/statements/class-declaration-emit.js';
import type { LLVMCodeGenContext } from '../compiler/llvm/codeGenContext.js';
import type { PipelineContext } from '../pipeline/types.js';
import { Token } from '../parser/helpers/token.js';

export const NATIVE_MODIFIER = 'native';

export function isNativeClass(node: LocatedASTNode): node is Located & ClassDeclaration<any>
{
    return 'statementKind' in node
        && node.statementKind === 'class-declaration'
        && !!(node as ClassDeclaration<any>).modifiers?.isNative;
}

/**
 * Registers `native` as a class modifier with the parser. It never matches
 * input itself: the core class declaration plugin consumes the modifier.
 */
export class NativeClassModifierPlugin<TNative = string>
{
    initializeParser(parser: Parser<TNative>): void
    {
        parser.registerScopedModifier({ modifier: 'Native', token: new Token(NATIVE_MODIFIER) }, 'class');
        // contextual keyword: still usable as an identifier elsewhere
        parser.nonReservedKeywords.add(NATIVE_MODIFIER);
    }

    can_parse(_source: StringCursor, _context: ParseContext, _parser: Parser<TNative>): boolean
    {
        return false;
    }

    parse(): never
    {
        throw new Error('NativeClassModifierPlugin does not parse input');
    }
}

/**
 * Infers a native class as a `NativeType` holding an LLVM struct.
 */
export class NativeClassInferTypePlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & ClassDeclaration<Type<LLVMIRType>>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (node: LocatedASTNode): node is Located & ClassDeclaration<Type<LLVMIRType>>
        {
            return isNativeClass(node);
        },

        function (classDecl, context, composer)
        {
            if (classDecl.extends)
                return context.reportRecoverableError(`native class ${classDecl.name} cannot extend another class`, classDecl.loc);

            const fields = new Map<string, LLVMIRType>();
            for (const prop of classDecl.properties)
            {
                if (prop.static)
                    return context.reportRecoverableError(`native class ${classDecl.name}: static property '${prop.name}' is not supported`, classDecl.loc);

                augmentResults(context, composer.inferType(prop as Located & ClassProperty<Type<any>>, context, composer));
                const propType = prop.type;
                if (propType?.kind !== 'native')
                    return context.reportRecoverableError(`native class ${classDecl.name}: property '${prop.name}' must have a native type`, classDecl.loc);
                fields.set(prop.name, (propType as NativeType<LLVMIRType>).native);
            }

            const struct: LLVMIRStructType = { kind: 'struct', name: `class.${classDecl.name}`, fields };
            const members = new Map<string | number | Symbol, PropertyDescriptor<Type<LLVMIRType>>>();
            const constructors: any[] = [];
            const self: NativeType<LLVMIRType> = { kind: 'native', native: struct };

            for (const prop of classDecl.properties)
                members.set(prop.name, { optional: false, readonly: !!prop.readonly, type: prop.type! });
            if (classDecl.constructor)
            {
                // return type of a constructor signature is the instance type itself
                constructors.push({
                    kind: 'function',
                    parameters: classDecl.constructor.parameters.map(p => ({ name: p.name, optional: p.optional ?? false, type: p.declaredType!, rest: p.rest ?? false })),
                    returnType: self,
                    typeParams: [],
                });
            }
            else
                constructors.push({ kind: 'function', parameters: [], returnType: self, typeParams: [] });
            for (const method of classDecl.methods)
            {
                if (method.static)
                    return context.reportRecoverableError(`native class ${classDecl.name}: static method '${method.name}' is not supported`, classDecl.loc);
                members.set(method.name, {
                    optional: false,
                    readonly: true,
                    type: {
                        kind: 'function',
                        parameters: method.parameters.map(p => ({ name: p.name, optional: p.optional ?? false, type: p.declaredType!, rest: p.rest ?? false })),
                        returnType: method.returnType!,
                        typeParams: method.generic ?? [],
                    } as any,
                });
            }

            context.registerVariable({
                name: classDecl.name,
                type: self,
                mutable: false,
                exported: classDecl.modifiers?.visibility === 'public',
            });

            for (const method of [classDecl.constructor, ...classDecl.methods])
            {
                if (!method)
                    continue;
                context.enterScope(method);
                if (!method.static)
                    context.registerVariable({ name: 'this', type: self, mutable: false, exported: false });
                context.exitScope(method);
                augmentResults(context, composer.inferType(method as Located & ClassMethod<Type<any>>, context, composer));
            }

            return context;
        })
{
}

/** Lowers a native class' members to LLVM types (same member lowering as a regular class). */
export class NativeClassLLVMInferTypePlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ClassDeclaration<LLVMIRType>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, LLVMTypeInferenceAnalyzer>('llvmInferType',
        function (node: LocatedASTNode): node is Located & ClassDeclaration<LLVMIRType>
        {
            return isNativeClass(node);
        },
        inferClassDeclarationLLVMTypes)
{
}

/** Emits a native class as an LLVM struct type plus its constructor and methods. */
export class NativeClassEmitPlugin extends ClassDeclarationEmitPlugin
{
    can_emit(node: LocatedASTNode, context: PipelineContext<any>): node is Located & ClassDeclaration<LLVMIRType>
    {
        return context.currentPhase == 'emit' && isNativeClass(node);
    }
}

export const NativeClassExtension: Extension<LLVMIRType> = {
    metadata: {
        name: 'native-class',
        version: '1.0.0',
        description: 'Adds the `native` class modifier: classes lowered to fixed-layout LLVM structs',
    },
    plugins: [
        new NativeClassModifierPlugin<LLVMIRType>() as any,
        new NativeClassInferTypePlugin() as any,
        new NativeClassLLVMInferTypePlugin() as any,
        new NativeClassEmitPlugin() as any,
    ],
};

export default NativeClassExtension;
