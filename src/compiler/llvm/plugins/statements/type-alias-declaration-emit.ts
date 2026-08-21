import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';

import type { TypeAliasDeclaration } from '../../../plugins/ecmascript/type-alias-declaration.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';

import type { Statement } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class TypeAliasDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & TypeAliasDeclaration<LLVMIRType>>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & TypeAliasDeclaration<LLVMIRType>
    {
        return 'statementKind' in expression && expression.statementKind === 'type-alias-declaration';
    }

    emit(_statement: Located & TypeAliasDeclaration<LLVMIRType>, context: LLVMCodeGenContext): CompilerResult
    {
        return context;
    }
}
