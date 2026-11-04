
import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import { i32Type, type LLVMIRType, type LLVMIRFunction, type LLVMIRBasicBlock, voidType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { BlockStatement, FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { NativeType } from '../../../semantic/plugins/type-inference/_types.js';

export class FunctionDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & FunctionDeclaration<LLVMIRType>>
{
    can_emit(expression: LocatedASTNode): expression is Located & FunctionDeclaration<LLVMIRType>
    {
        return 'type' in expression && expression.type === 'function-declaration'
            || 'statementKind' in expression && expression.statementKind === 'function-declaration';
    }

    emit(statement: Located & FunctionDeclaration<LLVMIRType>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {

        if (!statement.returnType)
            return context.reportRecoverableError('Function declaration must have a return type');

        // Build LLVMIRFunction node
        const func: LLVMIRFunction = {
            kind: 'function',
            name: statement.name,
            returnType: (statement.returnType as NativeType<LLVMIRType>).native,
            parameters: statement.parameters.map(param => ({ name: param.name as string, type: (param.declaredType as NativeType<LLVMIRType>).native })),
            blocks: [],
        };
        context.module.functions.push(func);

        context.enterScope(statement.body);
        func.blocks.push(context.currentBlock!);


        for (let i = 0; i < statement.parameters.length; i++)
        {
            const param = statement.parameters[i]!;
            context.registerVariable({ ...param, name: param.name as string, type: param.declaredType! as NativeType<LLVMIRType>, isParameter: true, ssa: `%${i}`, exported: statement.exported });
        }

        const bodyResult = walker.emit(statement.body as Located & BlockStatement, context, walker);

        // Ensure function ends with a return
        const lastInstr = context.currentBlock!.instructions.at(-1);
        const isVoid = (statement.returnType as NativeType<LLVMIRType>).native === voidType;
        if (lastInstr?.kind !== 'ret')
        {
            if (isVoid)
            {
                context.currentBlock!.instructions.push({ kind: 'ret' });
            }
            else
            {
                context.currentBlock!.instructions.push({ kind: 'ret', value: { kind: 'const-int', value: 0, type: (statement.returnType as NativeType<LLVMIRType>).native } });
            }
        }

        if (!bodyResult.success)
        {
            context.exitScope(statement.body);
            // context.currentBlock = previousBlock;
            return bodyResult;
        }

        context.exitScope(statement.body);
        // context.currentBlock = previousBlock;
        return context;
    }
}
