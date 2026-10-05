import type { CompilerResult, ILLVMEmitPlugin, LLVMEmitPlugin, LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';

import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { type LLVMVariable } from '../../codeGenerator.js';
import { i32Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode, MaybeLocated, PhaseSupport, PipelineContext } from '../../../../index.js';
import type { TypeInference, TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { NativeType, Type } from '../../../semantic/plugins/type-inference/_types.js';

export class IdentifierEmitPlugin implements ILLVMEmitPlugin<Located & ParameterExpression<any>>,
    TypeInference<Located & ParameterExpression<any>, LLVMIRType, 'llvmInferType'>
{
    readonly pluginTypes = ['emit'] as const;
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

        const variable = context.lookupVariable<LLVMVariable>(expression.name);
        if (variable)
        {
            // context.setType(expression, variable.type);
            let ssa = variable.ssa;
            if (!ssa)
            {
                ssa = context.nextSSA();
                context.setVariableSSA(expression.name, ssa);
                context.currentBlock!.instructions.push({
                    kind: 'load',
                    result: ssa,
                    type: variable.type.kind === 'native' ? variable.type.native : { kind: 'opaque' },
                    ptr: { kind: 'var', name: expression.name, type: { kind: 'ptr', to: (variable.type as NativeType<LLVMIRType>).native ?? i32Type } }
                });
            }

            return context.pass({ kind: 'ssa', name: ssa, type: variable.type.kind === 'native' ? variable.type.native : { kind: 'opaque' } });
        }
        return context.pass({ kind: 'var', name: expression.name.toString(), type: i32Type });
    }
}
