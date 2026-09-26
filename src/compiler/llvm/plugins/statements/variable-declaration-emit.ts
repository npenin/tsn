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

        const type = (decl.declaredType as NativeType<LLVMIRType>).native
            ?? (decl.initializer ? context.getType(decl.initializer) : undefined)
            ?? i32Type;
        const block = context.currentBlock!;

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
    readonly pluginTypes = ['emit'] as const;
}
