import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import { i32Type, isValue, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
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
        const type = decl.declaredType?.kind === 'native' ? decl.declaredType.native
            : existingVariable?.type.kind === 'native' ? existingVariable.type.native
                : decl.initializer ? context.getType(decl.initializer) ?? i32Type
                    : i32Type;
        const block = context.currentBlock!;

        context.registerVariable({
            name: decl.name,
            type: { kind: 'native', native: type } as NativeType<LLVMIRType>,
            mutable: !!decl.mutable,
            exported: false,
            ...(existingVariable && 'ssa' in existingVariable && typeof existingVariable.ssa === 'string'
                ? { ssa: existingVariable.ssa }
                : {}),
        });

        if (decl.initializer)
        {
            const value = walker.emit(decl.initializer, context, walker);
            if (!value?.success || !value.output)
                return augmentResults(context.reportRecoverableError('Failed to emit variable initializer expression'), value);
            if (!isValue(value.output))
                return augmentResults(context.reportRecoverableError('Variable initializer did not produce a value'), value);
            block.instructions.push({
                kind: 'store',
                value: value.output,
                ptr: { kind: 'ssa', name: context.getVariableSSA(decl.name)!, type: { kind: 'ptr', to: type } }
            });
        }
        return context;
    }
}
