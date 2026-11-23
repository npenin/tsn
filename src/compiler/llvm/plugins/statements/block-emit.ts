import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { BlockStatement, Statement } from '../../../../parser/statements/index.js';
import type { LLVMIRBasicBlock } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class BraceBlockStatementEmitPlugin
    extends LLVMEmitPlugin<Located & BlockStatement<Located & Statement>>
{
    can_emit(expression: LocatedASTNode): expression is Located & BlockStatement<Located & Statement>
    {
        return 'statementKind' in expression && expression.statementKind === 'block';
    }

    emit(statement: Located & BlockStatement<Located & Statement>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult<LLVMIRBasicBlock>
    {
        context.enterScope(statement);
        const block = context.currentBlock!;
        try
        {
            for (const stmt of statement.statements)
            {
                augmentResults(context, walker?.emit(stmt, context, walker));
            }
        }
        finally
        {
            // an exception inside must not be hidden by a scope mismatch
            context.exitScope(statement);
        }
        return context.pass(block);
    }
}
