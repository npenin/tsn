import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { BreakStatement, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class BreakStatementEmitPlugin extends LLVMEmitPlugin<Located & BreakStatement>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & BreakStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'break';
    }

    emit(_statement: BreakStatement, context: LLVMCodeGenContext): CompilerResult
    {
        context.currentBlock!.instructions.push({ kind: 'comment', text: 'break - jump to loop end' });
        context.currentBlock!.instructions.push({ kind: 'br', label: 'loop.end' }); // TODO: replace with actual label
        return context;
    }
}
