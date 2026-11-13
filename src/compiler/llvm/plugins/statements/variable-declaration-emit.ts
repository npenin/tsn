import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import { i32Type, isValue, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { lowerSemanticType } from '../type-inference/inferred-type.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { NativeType } from '../../../semantic/plugins/type-inference/_types.js';

export class VariableDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & VariableDeclaration<LLVMIRType>>
{
    can_emit(expression: LocatedASTNode): expression is Located & VariableDeclaration<LLVMIRType>
    {
        return 'statementKind' in expression && expression.statementKind === 'variable-declaration';
    }

    emit(decl: VariableDeclaration<LLVMIRType>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        if (typeof decl.name !== 'string')
            return context.reportRecoverableError('Destructuring variable declarations are not supported by the LLVM generator');

        const existingVariable = context.lookupVariable(decl.name);
        const semanticType = decl.declaredType ?? (decl.initializer ? context.executedPhases.inferType && (context.executedPhases.inferType as any).getType?.(decl.initializer) : undefined);
        const lowered = semanticType ? lowerSemanticType(semanticType, context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined) : undefined;
        const type = decl.declaredType?.kind === 'native' ? decl.declaredType.native
            : lowered?.kind === 'native' ? lowered.native
                : existingVariable?.type.kind === 'native' ? existingVariable.type.native
                    : decl.initializer ? context.getType(decl.initializer) ?? i32Type
                        : i32Type;
        const block = context.currentBlock!;
        const isGlobal = context.isModuleLevel;

        context.registerVariable({
            name: decl.name,
            type: { kind: 'native', native: type } as NativeType<LLVMIRType>,
            mutable: !!decl.mutable,
            exported: false,
            ...(isGlobal ? { isGlobal: true, ssa: decl.name } : {}),
            ...(!isGlobal && existingVariable && 'ssa' in existingVariable && typeof existingVariable.ssa === 'string'
                ? { ssa: existingVariable.ssa }
                : {}),
        });

        let initial: LLVMIRValue | undefined;
        if (decl.initializer)
        {
            const value = walker.emit(decl.initializer, context, walker);
            if (!value?.success || !value.output)
                return augmentResults(context.reportRecoverableError('Failed to emit variable initializer expression'), value);
            if (!isValue(value.output))
                return augmentResults(context.reportRecoverableError('Variable initializer did not produce a value'), value);
            initial = coerceNumeric(value.output, type, context) ?? value.output;
        }

        if (isGlobal)
        {
            const isConstant = initial === undefined || initial.kind === 'const-int' || initial.kind === 'const-float' || initial.kind === 'const-bool' || initial.kind === 'const-null';
            if (!isConstant)
                return context.reportRecoverableError(`Module-level initializer of '${decl.name}' must be a constant`, decl.loc);
            context.module.globals.push({
                kind: 'global',
                name: decl.name,
                type,
                value: initial ?? (type.kind === 'ptr' ? { kind: 'const-null', type } : type.kind === 'double' || type.kind === 'float' ? { kind: 'const-float', value: 0, type } : { kind: 'const-int', value: 0, type }),
                internal: !decl.exported,
            } as any);
            return context;
        }

        if (initial)
            block.instructions.push({
                kind: 'store',
                value: initial,
                ptr: { kind: 'ssa', name: context.getVariableSSA(decl.name)!, type: { kind: 'ptr', to: type } }
            });
        return context;
    }
}
