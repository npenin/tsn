import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';

import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import { isStandardLibrary } from '../stdlib-handler.js';
import type { ImportDeclaration } from '../../../plugins/statements/import-declaration.js';

import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class ImportDeclarationEmitPlugin
    extends LLVMEmitPlugin<Located & ImportDeclaration>
{
    readonly pluginTypes = ['emit'] as const;
    can_emit(expression: LocatedASTNode): expression is Located & ImportDeclaration
    {
        return 'statementKind' in expression && expression.statementKind === 'import-declaration';
    }

    emit(statement: ImportDeclaration, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        // if (isStandardLibrary(statement.from))
        // {
        //     return context;
        // }

        for (const spec of statement.imports)
        {
            const localName = spec.alias || spec.name;
            const mangledName = isStandardLibrary(statement.from) ? localName : context.mangleName(spec.name, statement.from);
            if (mangledName !== localName)
                context.registerImportMapping(localName, mangledName);
            const variable = context.lookupVariable(localName);
            if (variable?.type.kind === 'function')
            {
                context.module.functions.push({
                    blocks: [],
                    kind: 'function',
                    name: mangledName,
                    returnType: variable.type.returnType.kind === 'native' ? variable.type.returnType.native : { kind: 'opaque' },
                    parameters: variable.type.parameters.map((p, i) => ({ name: p.name as string, type: p.type.kind === 'native' ? p.type.native : { kind: 'opaque' } })),
                });
            }
        }
        return context;
    }
}
