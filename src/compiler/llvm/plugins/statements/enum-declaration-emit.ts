import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';

import type { EnumDeclaration } from '../../../plugins/statements/enum-declaration.js';

import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class EnumDeclarationEmitPlugin extends LLVMEmitPlugin<Located & EnumDeclaration>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & EnumDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'enum-declaration';
    }

    emit(_statement: EnumDeclaration, context: LLVMCodeGenContext): CompilerResult
    {
        // Enums are compile-time only for now.
        return context;
    }
}
