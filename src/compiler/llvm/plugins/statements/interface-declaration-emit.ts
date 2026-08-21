import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression } from '../../../../parser/expressions/expression.js';

import type { InterfaceDeclaration } from '../../../plugins/ecmascript/interface-declaration.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { Statement } from '../../../../parser/statements/index.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class InterfaceDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & InterfaceDeclaration<LLVMIRType>>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & InterfaceDeclaration<LLVMIRType>
    {
        return 'statementKind' in expression && expression.statementKind === 'interface-declaration';
    }

    emit(_statement: Located & InterfaceDeclaration<LLVMIRType>, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        return context;
        // Interfaces are type-only.
    }
}
