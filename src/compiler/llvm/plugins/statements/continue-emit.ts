import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { ContinueStatement, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class ContinueStatementEmitPlugin extends LLVMEmitPlugin<Located & ContinueStatement>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & ContinueStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'continue';
    }

    emit(_statement: ContinueStatement, context: LLVMCodeGenContext): CompilerResult
    {
        context.currentBlock!.instructions.push({ kind: 'comment', text: 'continue - jump to loop header' });
        context.currentBlock!.instructions.push({ kind: 'br', label: 'loop.cond' }); // TODO: replace with actual label
        return context;
    }
}
