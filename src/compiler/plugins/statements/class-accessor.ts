/**
 * Class accessor member plugin.
 * Parses getter and setter accessor declarations in class bodies (only active in 'class-members' mode).
 */

import { asFailure, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { FunctionDeclaration } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { ClassAccessor } from '../../../parser/statements/class-member-types.js';
import { parseVisibilityModifiers, GetToken, SetToken } from './class-member-utils.js';
import type { Located } from '../../../shared/extensions.js';

export class ClassAccessorPlugin<TType = string> implements StatementParserPlugin<Located & ClassAccessor<TType>, TType>
{
    readonly pluginTypes = ['parser'] as const;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & ExpressionLite): boolean
    {
        // Only parse in class-members mode
        if (context.currentMode !== 'class-members')
        {
            return false;
        }

        // Check if we're at the start of an accessor
        const view = source.freeze();

        view.skipWhitespace();

        parseVisibilityModifiers(view);

        view.skipWhitespace();

        // Accessors start with 'get' or 'set' keyword
        return GetToken.can_parse(view, /\s/) || SetToken.can_parse(view, /\s/);
    }

    parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TType>,
        previous?: Located & ExpressionLite
    ): PipelineRunResult<Located & ClassAccessor<TType>>
    {
        source.skipWhitespace();

        const start = source.getPosition();
        // Parse visibility and static modifiers
        const modifiers = parseVisibilityModifiers(source);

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

        const result = asStatement(parser.parse(source, context, parser), context);
        if (!result.success || !result.output)
            return asFailure(result);

        if (result.output.statementKind !== 'function-declaration')
            throw new Error(`Expected function declaration for accessor body`);

        const funcDecl = result.output as Located & FunctionDeclaration<TType>;

        const statement: Located & ClassAccessor<TType> = {
            statementKind: 'class-accessor',
            kind,
            name: funcDecl.name,
            type: funcDecl.returnType || funcDecl.parameters[0]?.paramType!,
            visibility: modifiers.visibility,
            static: modifiers.isStatic,
            body: funcDecl.body,
            loc: { start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
