import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';

import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { ReturnStatement, Statement } from '../../../../parser/statements/index.js';
import { isValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class ReturnStatementEmitPlugin
    extends LLVMEmitPlugin<Located & ReturnStatement>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & ReturnStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'return';
    }

    emit(statement: Located & ReturnStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const block = context.currentBlock!;

        if (statement.value)
        {
            const value = walker.emit(statement.value as Located & ExpressionLite, context, walker);
            if (!value?.success || !value.output)
            {
                return augmentResults(context.reportRecoverableError('Failed to emit return value expression'), value);
            }
            if (!isValue(value.output))
                return context.reportRecoverableError('Expected return value to be an SSA value');

            block.instructions.push({
                kind: 'ret',
                value: value.output
            });
        }
        else
        {
            block.instructions.push({ kind: 'ret' });
        }
        return context;
    }
}
