import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { IfStatement, Statement } from '../../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { isValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { PipelineContext } from '../../../../pipeline/types.js';

export class IfStatementEmitPlugin extends LLVMEmitPlugin<Located & IfStatement>
{
    readonly pluginTypes = ['emit'] as const;
    private labelCounter = 0;

    can_emit(expression: ExpressionLite | Statement, context: PipelineContext<any>): expression is IfStatement
    {
        return context.currentPhase == 'emit' && 'statementKind' in expression && expression.statementKind === 'if';
    }

    emit(statement: IfStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const block = context.currentBlock!;

        const thenLabel = `then.${this.labelCounter}`;
        const elseLabel = `else.${this.labelCounter}`;
        const endLabel = `endif.${this.labelCounter}`;
        this.labelCounter++;

        const condValue = walker.emit(statement.condition, context, walker);
        if (!condValue?.success)
            return augmentResults(context.reportRecoverableError('Failed to emit condition expression'), condValue);

        if (!isValue(condValue.output))
            return context.reportRecoverableError('Expected condition to be an SSA value');

        // Use condbr and br instructions in LLVM IR AST
        block.instructions.push({
            kind: 'condbr',
            condition: condValue.output,
            thenLabel,
            elseLabel: statement.elseBranch ? elseLabel : endLabel
        });
        // Then branch
        block.instructions.push({ kind: 'comment', text: `${thenLabel}:` });
        const thenResult = walker.emit(statement.thenBranch, context, walker);
        if (!thenResult.success)
            return thenResult;
        block.instructions.push({ kind: 'br', label: endLabel });
        // Else branch
        if (statement.elseBranch)
        {
            block.instructions.push({ kind: 'comment', text: `${elseLabel}:` });
            const elseResult = walker.emit(statement.elseBranch, context, walker);
            if (!elseResult.success)
                return elseResult;
            block.instructions.push({ kind: 'br', label: endLabel });
        }
        block.instructions.push({ kind: 'comment', text: `${endLabel}:` });
        return context;
    }
}
