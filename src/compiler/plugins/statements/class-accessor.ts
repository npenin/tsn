/**
 * Class accessor member plugin.
 * Parses getter and setter accessor declarations in class bodies (only active in 'class-members' mode).
 */

import { asFailure, asStatement, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { FunctionDeclaration, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassAccessor } from '../../../parser/statements/class-member-types.js';
import { parseModifiers, GetToken, SetToken } from './class-member-utils.js';
import type { Located } from '../../../shared/extensions.js';
import type { Type } from '../../semantic/plugins/type-inference/_types.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';
import { augmentResults } from '../../../pipeline/runner.js';

export class ClassAccessorPlugin<TNative = string> implements ParserWalkerPlugin<Located & ClassAccessor<Type<TNative>>, TNative>
{
    can_walk(node: ExpressionLite | Statement): node is Located & ClassAccessor<Type<TNative>>
    {
        return 'statementKind' in node && node.statementKind === 'class-accessor';
    }

    walk(accessor: ClassAccessor<Type<TNative>>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        if (context.success && accessor.body)
            return augmentResults(context, composer.walk(accessor.body, context, composer));
        return context;
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: Located & ExpressionLite): boolean
    {
        // Only parse in class-members mode
        if (context.currentMode !== 'class-members')
        {
            return false;
        }

        // Check if we're at the start of an accessor
        const view = source.freeze();

        view.skipWhitespaceAndComments(context.tokens);

        parseModifiers(view, context, { visibility: true, customModifiers: parser.modifiersByScope.get('class-accessor') });

        view.skipWhitespaceAndComments(context.tokens);

        // Accessors start with 'get' or 'set' keyword
        return GetToken.can_parse(view, /\s/) || SetToken.can_parse(view, /\s/);
    }

    parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        previous?: Located & ExpressionLite
    ): PipelineRunResult<Located & ClassAccessor<Type<TNative>>>
    {
        source.skipWhitespaceAndComments(context.tokens);

        const start = source.getPosition();
        // Parse visibility and static modifiers
        const modifiers = parseModifiers(source, context, { visibility: true, customModifiers: parser.modifiersByScope.get('class-accessor') });

        // Parse accessor kind (get or set)
        let kind: 'get' | 'set';
        if (GetToken.parse(source, /\s/))
        {
            kind = 'get';
        }
        else if (SetToken.parse(source, /\s/))
        {
            kind = 'set';
        }
        else
        {
            throw new Error(`Expected 'get' or 'set'`);
        }
        context.tokens.push({ start: source.offset - kind.length - 1, end: source.offset, type: 'keyword' });

        const result = parser.parse(source, context, parser);
        if (!result.success || !result.output)
            return asFailure(result);

        if (!('type' in result.output) || result.output.type !== 'function-declaration')
            throw new Error(`Expected function declaration for accessor body`);

        const funcDecl = result.output as Located & FunctionDeclaration<TNative>;

        const statement: Located & ClassAccessor<Type<TNative>> = {
            statementKind: 'class-accessor',
            kind,
            isAbstract: modifiers.isAbstract,
            name: funcDecl.name,
            type: (funcDecl.returnType || (funcDecl.parameters[0] as { declaredType?: Type<TNative> } | undefined)?.declaredType) as Type<TNative>,
            visibility: modifiers.visibility ?? 'public',
            static: modifiers.isStatic ?? false,
            body: funcDecl.body,
            parameters: funcDecl.parameters,
            returnType: funcDecl.returnType,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
