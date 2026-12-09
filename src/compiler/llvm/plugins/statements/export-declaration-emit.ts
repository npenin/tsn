import { LLVMEmitPlugin, type CompilerResult, type LLVMOutput } from '../../emit-plugin.js';

import type { ExportDeclaration } from '../../../plugins/statements/export-declaration.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class ExportDeclarationEmitPlugin extends LLVMEmitPlugin<Located & ExportDeclaration>
{
    can_emit(expression: LocatedASTNode): expression is Located & ExportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'export-declaration';
    }

    emit(statement: ExportDeclaration, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        if (statement.declaration)
        {
            // `export function f` / `export const x`: the declaration is visible to other modules at link time
            (statement.declaration as { exported?: boolean }).exported = true;
            const declarationResult = walker!.emit(statement.declaration as Located & Statement, context, walker);
            return augmentResults<LLVMOutput>(context, declarationResult);
        }
        return context;
    }
}
