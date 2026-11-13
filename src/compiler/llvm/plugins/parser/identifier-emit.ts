import type { CompilerResult, ILLVMEmitPlugin, LLVMEmitPlugin, LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';

import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { type LLVMVariable } from '../../codeGenerator.js';
import { i1Type, i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode, MaybeLocated, PhaseSupport, PipelineContext } from '../../../../index.js';
import type { TypeInference, TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { NativeType, Type } from '../../../semantic/plugins/type-inference/_types.js';

export class IdentifierEmitPlugin implements ILLVMEmitPlugin<Located & ParameterExpression<any>>,
    TypeInference<Located & ParameterExpression<any>, LLVMIRType, 'llvmInferType'>
{
    can_walk(expression: LocatedASTNode): expression is Located & (ParameterExpression<any>)
    {
        return 'type' in expression && expression.type === 'param';
    }
    can_emit(expression: LocatedASTNode): expression is Located & (ParameterExpression<any>)
    {
        return this.can_walk(expression);
    }
    can_llvmInferType(expression: LocatedASTNode): expression is Located & (ParameterExpression<any>)
    {
        return this.can_walk(expression);
    }

    walk(exp: Located & (ParameterExpression<any>), context: PipelineContext<any>)
    {
        return context.pass(exp);
    }

    llvmInferType<T>(expression: ParameterExpression<T>, context: LLVMTypeInferenceContext): CompilerResult<LLVMIRType>
    {
        if (expression.type !== 'param')
        {
            return context.reportRecoverableError('Expression is not a parameter expression');
        }

        if (expression.name === 'true' || expression.name === 'false')
            return context.pass(i1Type);

        const variable = context.lookupVariable<LLVMVariable>(expression.name);
        if (variable)
        {
            if (variable.type.kind !== 'native')
                context.reportUnrecoverableError(`Variable ${String(variable.name)} is not native`, (variable.type as MaybeLocated).loc);
            context.setType(expression, variable.type);
            return context.pass((variable.type as NativeType<LLVMIRType>).native);
        }
        return context.pass(i32Type);
    }
    emit<T>(expression: ParameterExpression<T>, context: LLVMCodeGenContext): CompilerResult
    {
        if (expression.type !== 'param')
        {
            return context.reportRecoverableError('Expression is not a parameter expression');
        }

        if (expression.name === 'true' || expression.name === 'false')
        {
            return context.pass({ kind: 'const-bool', value: expression.name === 'true', type: i1Type });
        }
        if (expression.name === 'undefined')
            return context.pass({ kind: 'const-int', value: -1, type: i32Type });

        const variable = context.lookupVariable<LLVMVariable>(expression.name);
        if (variable)
        {
            const type = variable.type.kind === 'native' ? variable.type.native : { kind: 'opaque' as const };
            if (variable.isGlobal)
            {
                const result = context.nextSSA();
                context.currentBlock!.instructions.push({
                    kind: 'load', result, type,
                    ptr: context.variablePointer(expression.name.toString(), type) as any,
                });
                return context.pass({ kind: 'ssa', name: result, type });
            }
            if (!variable.isParameter && !variable.isExternal)
            {
                const result = context.nextSSA();
                context.currentBlock!.instructions.push({
                    kind: 'load',
                    result,
                    type,
                    ptr: { kind: 'ssa', name: variable.ssa, type: { kind: 'ptr', to: type } },
                });
                return context.pass({ kind: 'ssa', name: result, type });
            }

            return context.pass({ kind: 'ssa', name: variable.ssa, type });
        }
        return context.pass({ kind: 'var', name: expression.name.toString(), type: i32Type });
    }
}
