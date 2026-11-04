import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { BlockStatement, ClassDeclaration, Statement } from '../../../../parser/statements/index.js';
import { createBlock, type LLVMIRFunction, type LLVMIRType, voidType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineContext } from '../../../../pipeline/types.js';
import type { NativeType } from '../../../semantic/plugins/type-inference/_types.js';

export class ClassDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & ClassDeclaration<LLVMIRType>>
{

    can_emit(expression: LocatedASTNode, context: PipelineContext<any>): expression is Located & ClassDeclaration<LLVMIRType>
    {
        return context.currentPhase == 'emit' && 'statementKind' in expression && expression.statementKind === 'class-declaration'
        // classes carrying extension-defined modifiers (e.g. `native`) are handled by the extension that registered them
        // && !(expression as ClassDeclaration<LLVMIRType>).modifiers?.custom?.length;
    }

    emit(classDecl: Located & ClassDeclaration<LLVMIRType>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const isExported = classDecl.modifiers.visibility === 'public';

        const contextWithTypeState = context as LLVMCodeGenContext &
        {
            __opaqueClassTypes?: Set<string>;
        };
        const opaqueClassTypes = contextWithTypeState.__opaqueClassTypes ?? new Set<string>();
        contextWithTypeState.__opaqueClassTypes = opaqueClassTypes;

        const referencedClassNames = new Set<string>();
        for (const prop of classDecl.properties)
        {
            const propType = prop.type!;
            if (propType.kind !== 'native')
                throw new Error(`Expected native type for property ${prop.name}, got ${propType.kind}`);
            if (propType.native.kind == 'ptr' && propType.native.to.kind === 'struct')
            {
                const classMatch = propType.native.to.name.match(/%class\.([A-Za-z_][A-Za-z0-9_]*)\*/);
                if (classMatch?.[1] && classMatch[1] !== classDecl.name)
                {
                    referencedClassNames.add(classMatch[1]);
                }
            }
        }

        for (const referencedClass of referencedClassNames)
        {
            const opaqueDecl = `class.${referencedClass} = type opaque`;
            if (!opaqueClassTypes.has(opaqueDecl))
            {
                context.module?.globals.push({
                    kind: 'global',
                    name: `class.${referencedClass}`,
                    type: { kind: 'opaque' }
                });
                opaqueClassTypes.add(opaqueDecl);
            }
        }

        const classStructName = `class.${classDecl.name}`;
        const llvmFieldTypes = classDecl.properties.map(prop => ({ name: prop.name, type: prop.type as NativeType<LLVMIRType> })!);

        context.module?.globals.push({
            kind: 'global',
            name: classStructName,
            type: { kind: 'struct', name: classStructName, fields: new Map(llvmFieldTypes.map(t => [t.name, t.type.native])) },
            private: isExported
        });

        context.registerClassFields(classDecl.name, classDecl.properties.map(prop => ({
            name: prop.name,
            type: (prop.type as NativeType<LLVMIRType>)!.native
        })));

        if (classDecl.constructor)
        {
            const constructorName = context.mangleName(`${classDecl.name}.constructor`);

            const thisType = { kind: 'ptr', to: { kind: 'struct', name: classStructName, fields: new Map(llvmFieldTypes.map(t => [t.name, t.type.native])) } } as const;
            const constructorFn: LLVMIRFunction = {
                kind: 'function',
                name: constructorName,
                returnType: voidType,
                parameters: [
                    { name: 'this', type: thisType },
                    ...classDecl.constructor.parameters.map(p => ({ name: p.name as string, type: (p.declaredType! as NativeType<LLVMIRType>).native }))
                ],
                blocks: [{
                    kind: 'block',
                    label: context.nextLabel('entry'),
                    instructions: []
                }],
            };

            context.module?.functions.push(constructorFn);

            const block = constructorFn.blocks[0]!;
            const prevBlock = context.currentBlock;
            context.currentBlock = block;
            context.enterScope(classDecl);

            const result = walker.emit(classDecl.constructor.body as Located & BlockStatement<Located & Statement>, context, walker);

            const lastInstr = block.instructions.at(-1);
            if (lastInstr?.kind !== 'ret')
            {
                block.instructions.push({
                    kind: 'ret',
                });
            }

            if (!result.success)
            {
                context.exitScope(classDecl);
                context.currentBlock = prevBlock;
                return result;
            }

            context.exitScope(classDecl);
            context.currentBlock = prevBlock;
        }

        for (const method of classDecl.methods)
        {
            const methodName = `${classDecl.name}.${method.name}`;

            const returnType = method.returnType!;

            const thisType = { kind: 'ptr', to: { kind: 'struct', name: classStructName, fields: new Map(llvmFieldTypes.map(t => [t.name, t.type.native])) } } as const;
            const methodFn: LLVMIRFunction = {
                kind: 'function',
                name: methodName,
                returnType: (returnType as NativeType<LLVMIRType>).native,
                parameters: [
                    { name: 'this', type: thisType },
                    ...method.parameters.map(p => ({ name: p.name as string, type: (p.declaredType! as NativeType<LLVMIRType>).native }))
                ],
                blocks: []
            };
            context.module?.functions.push(methodFn);

            const block = createBlock(methodFn);
            const prevBlock = context.currentBlock;
            context.currentBlock = block;
            context.enterScope(method);

            const result = walker.emit(method.body as Located & BlockStatement<Located & Statement>, context, walker);

            const lastInstr = block.instructions.at(-1);
            if (lastInstr?.kind !== 'ret')
            {
                if ((returnType as NativeType<LLVMIRType>).native === voidType)
                {
                    block.instructions.push({
                        kind: 'ret',
                    });
                }
                else
                {
                    block.instructions.push({
                        kind: 'ret',
                        value: { kind: 'const-int', value: 0, type: (returnType as NativeType<LLVMIRType>).native },
                    });
                }
            }

            if (!result.success)
            {
                context.exitScope(method);
                context.currentBlock = prevBlock;
                return result;
            }

            context.exitScope(method);
            context.currentBlock = prevBlock;
        }
        return context;
    }
}
