import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';
import { firstTryOfLoop, leaveTries } from './try-emit.js';
import type { LLVMEmitPlugin as EmitWalker } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { BreakStatement, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { emitDrops } from '../ownership/drops.js';

export class BreakStatementEmitPlugin extends LLVMEmitPlugin<Located & BreakStatement>
{
    can_emit(expression: LocatedASTNode): expression is Located & BreakStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'break';
    }

    emit(statement: BreakStatement, context: LLVMCodeGenContext, walker: EmitWalker): CompilerResult
    {
        const loop = context.findLoop(statement.label);
        if (!loop)
            return context.reportRecoverableError(statement.label ? `No enclosing loop is labelled '${statement.label}'` : 'Break statement is not inside a loop', statement.loc);
        const left = leaveTries(context, walker, firstTryOfLoop(context, loop.depth));
        if (left)
            return left;
        emitDrops(context, walker, loop.breakDepth, statement.loc);
        context.currentBlock!.instructions.push({ kind: 'br', label: loop.breakLabel });
        return context;
    }
}
