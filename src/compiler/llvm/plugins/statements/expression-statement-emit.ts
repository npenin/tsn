import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';

import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { ExpressionStatement, Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineContext } from '../../../../pipeline/types.js';

export class ExpressionStatementEmitPlugin
    extends LLVMEmitPlugin<Located & ExpressionStatement>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode, context: PipelineContext<any>): expression is Located & ExpressionStatement
    {
        return context.currentPhase == 'emit' && 'statementKind' in expression && expression.statementKind === 'expression';
    }

    emit(statement: Located & ExpressionStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        return walker.emit(statement.expression as Located & ExpressionLite, context, walker);
    }
}
