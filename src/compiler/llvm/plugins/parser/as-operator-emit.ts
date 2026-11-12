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
import type { LLVMCodeGenerator } from '../../codeGenerator.js';

export class AsOperatorEmitPlugin
    implements PhaseSupport<'emit', LLVMCodeGenContext, LocatedASTNode, Located & AsExpression<TypeExpression<Type<LLVMIRType>>>, LLVMOutput, LLVMOutput, Located & ExpressionLite, LLVMCodeGenerator>
{
    emit(node: Located & AsExpression<TypeExpression<Type<LLVMIRType>>>, context: LLVMCodeGenContext, walker: LLVMCodeGenerator): PipelineRunResult<LLVMOutput>
    {
        const result = walker.emit(node.left as LocatedASTNode, context, walker);
        if (!result.success || !result.output || !isValue(result.output))
            return result;

        const targetType = context.getType(node.left);
        if (!targetType || targetType.kind === 'opaque' || result.output.type.kind === targetType.kind)
            return result;

        const integerWidth = (type: LLVMIRType): number | undefined =>
        {
            switch (type.kind)
            {
                case 'i1': return 1;
                case 'i8':
                case 'u8': return 8;
                case 'i16':
                case 'u16': return 16;
                case 'i32':
                case 'u32': return 32;
                case 'i64':
                case 'u64': return 64;
                case 'i128':
                case 'u128': return 128;
                default: return undefined;
            }
        };
        const sourceWidth = integerWidth(result.output.type);
        const targetWidth = integerWidth(targetType);
        if (sourceWidth === undefined || targetWidth === undefined)
            return result;
        if (sourceWidth === targetWidth)
            return context.pass({ ...result.output, type: targetType });

        const castResult = context.nextSSA();
        const op = sourceWidth > targetWidth
            ? 'trunc'
            : result.output.type.kind.startsWith('u') || result.output.type.kind === 'i1' ? 'zext' : 'sext';
        context.currentBlock!.instructions.push({
            kind: 'cast',
            op,
            result: castResult,
            value: result.output,
            toType: targetType,
        });
        return context.pass({ kind: 'ssa', name: castResult, type: targetType });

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
