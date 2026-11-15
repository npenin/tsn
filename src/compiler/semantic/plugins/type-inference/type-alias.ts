import type { TypeAliasDeclaration } from '../../../plugins/ecmascript/type-alias-declaration.js';
import type { TypeInferenceContext, TypeInferenceAnalyzer } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Type } from './_types.js';
import { registerTypeAliasType } from './_inheritance.js';
import { bindAliasTarget } from './_declare.js';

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
            {
                const bound = bindMemberReferences(statement.type, name, context);
                context.registerVariable({ name, type: bound, mutable: false, exported: false });
                registerTypeAliasType(name, bound);
            }
            return context;
        })
{
}

/**
 * `type K = typeof a | OtherAlias | { ... }`: the members that are bare names refer to declarations of THIS module. An importer of `K` cannot see
 * them (and would read their members as `any`), so they are bound here, while the module's names are in scope. A name that is not declared yet
 * (a recursive or later alias) stays a reference.
 */
function bindMemberReferences(type: Type<any>, selfName: string, context: TypeInferenceContext<any>): Type<any>
{
    if (type.kind === 'typeRef')
        return bindAliasTarget(type, selfName, targetName => context.lookupVariable(targetName)?.type);
    if (type.kind !== 'union' && type.kind !== 'intersection')
        return type;
    const members = type.members.map((member): Type<any> =>
    {
        if (member.kind !== 'typeRef' || member.base || member.modulePath || member.typeArgs?.length || !member.name || member.name === selfName)
            return member;
        const found = context.lookupVariable(member.name)?.type;
        return found && found.kind !== 'typeRef' ? found : member;
    });
    return members.some((member, index) => member !== type.members[index]) ? { ...type, members } as Type<any> : type;
}
