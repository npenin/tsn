import type { CompilerResult, ILLVMEmitPlugin, LLVMEmitPlugin } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';

import { CallExpression } from '../../../../parser/expressions/call-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { i32Type, isValue, typeToLLVM, type LLVMIRFunction, type LLVMIRType, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ASTNode, ASTNoPhaseSupport, Located, LocatedASTNode, PipelineContext, PipelineRunResult } from '../../../../index.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';

export class CallEmitPlugin implements ILLVMEmitPlugin<Located & CallExpression<any, any>>
{
    can_walk(expression: ExpressionLite | Statement): expression is Located & (CallExpression<any, any>)
    {
        return 'type' in expression && expression.type === 'call';
    }

    walk(expression: Located & (CallExpression<any, any>), context: PipelineContext<any>, walker: ASTNoPhaseSupport): PipelineRunResult<LocatedASTNode>
    {
        if (expression.source)
        {
            const sourceResult = walker.walk(expression.source as ExpressionLite as LocatedASTNode, context, walker);
            if (!sourceResult || !sourceResult.success)
            {
                return sourceResult || { success: false, errors: [{ message: 'Failed to emit call source' }], warnings: [] };
            }
        }

        for (const arg of expression.arguments)
        {
            const argResult = walker.walk(arg as ExpressionLite as LocatedASTNode, context, walker);
            if (!argResult || !argResult.success || !argResult.output)
            {
                return argResult || context.reportRecoverableError('Failed to emit call argument');
            }
        }

        return context;
    }

    can_emit(expression: ExpressionLite | Statement | Type<any>): expression is Located & (CallExpression<any, any>)
    {
        return 'type' in expression && expression.type === 'call';
    }

    emit(expression: Located & (CallExpression<any, any>), context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        if (expression.source)
        {
            const sourceResult = walker.emit(expression.source as ASTNode as LocatedASTNode, context, walker);
            if (!sourceResult || !sourceResult.success)
            {
                return sourceResult || { success: false, errors: [{ message: 'Failed to emit call source' }], warnings: [] };
            }
        }

        if (expression.method.type !== 'const')
        {
            return context.reportRecoverableError(`Only constant method calls can be emitted directly, got ${expression.method.type}`);
        }

        const methodName = expression.method.value;
        const argValues: LLVMIRValue[] = [];
        const funcType = context.getType(expression.method);
        if (funcType?.kind !== 'function')
        {
            return context.reportUnrecoverableError(`Unable to determine function type for call to ${methodName}`);
        }
        if (context.lookupVariable(methodName)?.isExternal
            && !context.module.functions.some(func => func.name === methodName))
        {
            context.module.functions.unshift({
                kind: 'function',
                name: methodName,
                returnType: funcType.returnType,
                parameters: funcType.parameters,
                blocks: [],
                linkage: 'external',
            });
        }

        for (let i = 0; i < funcType.parameters.length; i++)
        {
            const arg = expression.arguments[i];
            const argResult = walker.emit(arg as ASTNode as LocatedASTNode, context, walker);
            if (!argResult || !argResult.success || !argResult.output)
            {
                return argResult || { success: false, errors: [{ message: 'Failed to emit call argument' }], warnings: [] };
            }
            let actualValue = argResult.output;
            if (!isValue(actualValue))
                return context.reportUnrecoverableError('Call argument did not produce a value');

            if (actualValue.type.kind !== funcType.parameters[i]?.type.kind)
            {
                if (actualValue.kind !== 'ssa' || actualValue.literal?.type.kind != funcType.parameters[i]?.type.kind && funcType.parameters[i]?.type.kind !== 'opaque')
                    return context.reportUnrecoverableError(`Expected argument ${i} to be ${JSON.stringify(funcType.parameters[i])} but got ${JSON.stringify(actualValue.type)}`);

                if (actualValue.literal?.ssa)
                    actualValue = actualValue.literal.ssa;
            }

            // const importMap = getStdlibImportMap(context);
            // const importInfo = importMap?.get(methodName);
            // const paramType = importInfo?.params?.[argValues.length];
            // const expectsCString = typeof paramType === 'string' && paramType.includes('i8*');
            // const isStringLiteral = arg instanceof ConstantExpression && typeof arg.value === 'string';
            // const isStringValue = isStringLiteral || (context.getType(arg)?.internalType?.includes('%class.ECMAScriptString') ?? false);
            // if (expectsCString && isStringValue)
            // {
            //     const conversionResult = context.nextSSA();
            //     context.emit(`${conversionResult} = call i8* @__ecmascript_string_to_cstring(%class.ECMAScriptString* ${argValue})`);
            //     actualValue = conversionResult;
            //     argType = 'i8*';
            // }

            argValues.push(actualValue);
        }

        const resultReg = context.nextSSA();
        const returnType = (context.getType(expression) ?? i32Type) as LLVMIRType;
        context.currentBlock!.instructions.push({
            kind: 'call',
            result: resultReg,
            func: { kind: 'var', name: methodName, type: { kind: 'function', returnType, parameters: argValues.map((arg, i) => ({ name: `arg${i}`, type: arg.type })) } },
            args: argValues,
            type: returnType
        });
        return context.pass({ kind: 'ssa', name: resultReg, type: returnType });
    }
}
