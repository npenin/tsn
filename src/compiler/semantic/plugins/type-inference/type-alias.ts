import type { TypeAliasDeclaration } from '../../../plugins/ecmascript/type-alias-declaration.js';
import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Type } from './_types.js';

/**
 * `type Modifiers<T> = A & { visibility?: ... }` is registered under its name (like an interface), so
 * `result: Modifiers<T>` resolves to the aliased type. Type parameters of a generic alias stay unresolved
 * references (members of them are looked up as `any`).
 */
export class TypeInferenceTypeAliasDeclarationPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & TypeAliasDeclaration<Type<any>>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
        function (node: LocatedASTNode): node is Located & TypeAliasDeclaration<Type<any>>
        {
            return 'statementKind' in node && node.statementKind === 'type-alias-declaration';
        },
        function (statement, context)
        {
            const name = (statement.source as { name?: string; base?: { name?: string } }).name ?? (statement.source as { base?: { name?: string } }).base?.name;
            if (name && statement.type && !context.lookupVariable(name))
                context.registerVariable({ name, type: statement.type, mutable: false, exported: false });
            return context;
        })
{
}
