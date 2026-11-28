import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';
import { firstTryOfLoop, leaveTries } from './try-emit.js';
import type { LLVMEmitPlugin as EmitWalker } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { ContinueStatement, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { emitDrops } from '../ownership/drops.js';

export class ContinueStatementEmitPlugin extends LLVMEmitPlugin<Located & ContinueStatement>
{
    can_emit(expression: LocatedASTNode): expression is Located & ContinueStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'continue';
    }

    emit(statement: ContinueStatement, context: LLVMCodeGenContext, walker: EmitWalker): CompilerResult
    {
        const loop = context.findLoop(statement.label);
        if (!loop)
            return context.reportRecoverableError(statement.label ? `No enclosing loop is labelled '${statement.label}'` : 'Continue statement is not inside a loop', statement.loc);
        const left = leaveTries(context, walker, firstTryOfLoop(context, loop.depth));
        if (left)
            return left;
        emitDrops(context, walker, loop.continueDepth, statement.loc);
        context.currentBlock!.instructions.push({ kind: 'br', label: loop.continueLabel });
        return context;
    }
}
