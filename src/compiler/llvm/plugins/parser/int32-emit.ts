import type { CompilerResult, ILLVMEmitPlugin } from '../../emit-plugin.js';

import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import { i32Type } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineContext } from '../../../../pipeline/types.js';

export class Int32EmitPlugin implements ILLVMEmitPlugin<Located & ConstantExpression<number>>
{
    readonly pluginTypes = ['emit'] as const;

    can_walk(expression: LocatedASTNode): expression is Located & (ConstantExpression<number>)
    {
        return expression instanceof ConstantExpression && typeof expression.value === 'number';
    }

    can_emit(expression: LocatedASTNode): expression is Located & (ConstantExpression<number>)
    {
        return this.can_walk(expression);
    }

    emit(expression: Located & (ConstantExpression<number>), context: LLVMCodeGenContext): CompilerResult
    {
        return context.pass({ kind: 'const-int', value: expression.value, type: i32Type });
    }

    walk(expression: Located & (ConstantExpression<number>), context: PipelineContext<any>): CompilerResult<LocatedASTNode>
    {
        return context.pass(expression);
    }
}
