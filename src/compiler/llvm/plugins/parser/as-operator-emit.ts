import type { LLVMOutput } from '../../emit-plugin.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import { isValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { AsExpression } from '../../../../parser/plugins/as-operator-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PhaseSupport, PipelineRunResult } from '../../../../pipeline/types.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import type { TypeExpression } from '../../../../parser/types.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import type { LLVMCodeGenerator } from '../../codeGenerator.js';

export class AsOperatorEmitPlugin
    implements PhaseSupport<'emit', LLVMCodeGenContext, LocatedASTNode, Located & AsExpression<TypeExpression<Type<LLVMIRType>>>, LLVMOutput, LLVMOutput, Located & ExpressionLite, LLVMCodeGenerator>
{
    emit(node: Located & AsExpression<TypeExpression<Type<LLVMIRType>>>, context: LLVMCodeGenContext, walker: LLVMCodeGenerator): PipelineRunResult<LLVMOutput>
    {
        const result = walker.emit(node.left as LocatedASTNode, context, walker);
        if (!result.success || !result.output || !isValue(result.output))
            return result;

        const targetType = context.getType(node) ?? context.getType(node.left);
        if (!targetType || targetType.kind === 'opaque' || result.output.type.kind === targetType.kind)
            return result;

        const converted = coerceNumeric(result.output, targetType, context);
        return converted ? context.pass(converted) : result;
    }

    can_walk(expression: LocatedASTNode): expression is Located & (AsExpression<LLVMIRType>)
    {
        return 'type' in expression
            && expression.type === ExpressionType.BinaryExpression
            && 'operator' in expression
            && expression.operator === 'as';
    }

    can_emit(expression: LocatedASTNode)
    {
        return this.can_walk(expression)
    }

}
