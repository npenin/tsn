import { LLVMEmitPlugin, type CompilerResult, type IEmitPlugin, type ILLVMEmitPlugin, type LLVMOutput } from '../../emit-plugin.js';

import { MemberExpression } from '../../../../parser/expressions/member-expression.js';
import { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import { i32Type, isValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ASTNoPhaseSupport, PipelineContext } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { ExpressionLite } from '../../../../parser/expressions/index.js';

export class MemberEmitPlugin extends LLVMEmitPlugin<Located & MemberExpression<any, any, any>>
{
    can_walk(expression: LocatedASTNode): expression is Located & (MemberExpression<any, any, any>)
    {
        return 'type' in expression
            && expression.type === 'member'
            && (expression as Located & MemberExpression<any, any, any>).optional === false;
    }

    walk(expression: Located & (MemberExpression<any, any, any>), context: PipelineContext<any>, walker: ASTNoPhaseSupport): CompilerResult<LocatedASTNode>
    {
        augmentResults(context, walker.walk(expression.source as ASTNode as LocatedASTNode, context, walker));

        augmentResults(context, walker.walk(expression.member as ASTNode as LocatedASTNode, context, walker));

        return context.pass(expression);
    }

    can_emit(node: LocatedASTNode, context: LLVMCodeGenContext, root: IEmitPlugin<LLVMOutput, LocatedASTNode, LLVMCodeGenContext, any>, previous?: (Located & ExpressionLite) | undefined): boolean
    {
        return this.can_walk(node);
    }

    emit(expression: Located & (MemberExpression<any, any, any>), context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        const sourceResult = walker.emit(expression.source as ASTNode as LocatedASTNode, context, walker);
        if (!sourceResult?.success || !sourceResult.output)
        {
            if (!sourceResult?.output)
                return context.reportRecoverableError('Failed to emit source expression');
            return augmentResults<LLVMOutput>(context, sourceResult);
        }


        let memberName: string | undefined;
        switch (expression.member.type)
        {
            case 'param':
                memberName = expression.member.name;
                break;
            case 'const':
                memberName = expression.member.value;
                break;
        }

        if (!memberName)
            return context.reportRecoverableError('Member name must be an identifier', (expression.member as unknown as Located).loc);

        const sourceType = context.getType(expression.source);
        if (!sourceType || sourceType.kind !== 'ptr' || sourceType.to.kind !== 'struct')
            return context.reportRecoverableError(`Cannot access member on non-struct type: ${sourceType}`);
        if (!isValue(sourceResult.output))
            return context.reportRecoverableError('Member source did not produce a valid value');

        const structType = sourceType.to;
        const fieldIndex = context.getFieldIndex ? context.getFieldIndex(structType, memberName) : 0;

        const gepResult = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'gep',
            result: gepResult,
            type: structType,
            ptr: sourceResult.output,
            indices: [
                { kind: 'const-int', value: 0, type: i32Type },
                { kind: 'const-int', value: fieldIndex, type: i32Type },
            ]
        });

        const memberType = context.getType(expression) ?? i32Type;
        const loadResult = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'load',
            result: loadResult,
            type: memberType,
            ptr: { kind: 'ssa', name: gepResult, type: { kind: 'ptr', to: memberType } }
        });

        return context.pass({ kind: 'ssa', name: loadResult, type: memberType });
    }
}
