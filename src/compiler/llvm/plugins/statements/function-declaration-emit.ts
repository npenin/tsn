
import { LLVMEmitPlugin, type CompilerResult, type LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import { i32Type, type LLVMIRType, type LLVMIRFunction, type LLVMIRBasicBlock, voidType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { BlockStatement, FunctionDeclaration, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { NativeType, Type } from '../../../semantic/plugins/type-inference/_types.js';
import { lowerSemanticType } from '../type-inference/inferred-type.js';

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

        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        const parameterTypes = statement.parameters.map(param =>
        {
            const semanticType = param.declaredType as Type<LLVMIRType> | undefined;
            const loweredType = lowerSemanticType(semanticType, typeContext);
            return loweredType?.kind === 'native' ? loweredType.native : undefined;
        });
        const invalidParameterIndex = parameterTypes.findIndex(type => !type);
        if (invalidParameterIndex >= 0)
        {
            return context.reportRecoverableError(
                `Unable to lower parameter '${String(statement.parameters[invalidParameterIndex]!.name)}' to an LLVM type`,
                statement.parameters[invalidParameterIndex]!.loc
            );
        }

        const loweredReturn = lowerSemanticType(statement.returnType as Type<LLVMIRType>, typeContext);
        if (loweredReturn?.kind !== 'native')
            return context.reportRecoverableError(`Unable to lower return type of '${statement.name}' to an LLVM type`, statement.loc);
        const returnNative = loweredReturn.native;

        // Build LLVMIRFunction node
        const func: LLVMIRFunction = {
            kind: 'function',
            name: statement.name,
            returnType: returnNative,
            parameters: statement.parameters.map((param, index) => ({ name: param.name as string, type: parameterTypes[index]! })),
            blocks: [],
        };
        context.module.functions.push(func);

        context.enterScope(statement.body);
        func.blocks.push(context.currentBlock!);


        for (let i = 0; i < statement.parameters.length; i++)
        {
            const param = statement.parameters[i]!;
            context.registerVariable({
                ...param,
                name: param.name as string,
                type: { kind: 'native', native: parameterTypes[i]! } as NativeType<LLVMIRType>,
                isParameter: true,
                ssa: String(param.name),
                exported: statement.exported,
            });
        }

        const outerReturnType = context.currentReturnType;
        context.currentReturnType = returnNative;
        const bodyResult = walker.emit(statement.body as Located & BlockStatement, context, walker);
        context.currentReturnType = outerReturnType;

        // Ensure function ends with a return
        const lastInstr = context.currentBlock!.instructions.at(-1);
        const isVoid = returnNative === voidType;
        if (lastInstr?.kind !== 'ret')
        {
            if (isVoid)
            {
                context.currentBlock!.instructions.push({ kind: 'ret' });
            }
            else
            {
                context.currentBlock!.instructions.push({ kind: 'ret', value: { kind: 'const-int', value: 0, type: returnNative } });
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
