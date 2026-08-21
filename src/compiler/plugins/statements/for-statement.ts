/**
 * Enhanced For Statement Plugin
 * Parses:
 *   - Traditional: for (init; condition; increment) { ... }
 *   - For-in: for (const key in object) { ... }
 *   - For-of: for (const item of array) { ... }
 */


import { asExpression, asStatement, type Parser, type StringCursor } from '../../../parser/parser.js';
import type { ParseContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import { Token } from '../../../parser/helpers/token.js';
import type { StatementParserPlugin } from '../../../shared/statement-plugin.js';
import type { ForStatement, TraditionalForStatement, ForInStatement, ForOfStatement, Statement } from '../../../parser/statements/index.js';
import type { Located } from '../../../shared/extensions.js';
import type { SourcePosition, SourceSpan } from '../../../parser/types.js';

const forToken = new Token('for');
const openParen = new Token('(');
const closeParen = new Token(')');
const forInstructionSplit = new Token(';');
const inToken = new Token('in');
const ofToken = new Token('of');
const constToken = new Token('const');
const letToken = new Token('let');

export class ForStatementPlugin<TType> implements StatementParserPlugin<ForStatement, TType>
{
    readonly pluginTypes = ['parser'] as const;

    initializeParser(parser: Parser<TType>): void
    {
        forToken.registerKeyword(parser);
        openParen.registerKeyword(parser);
        closeParen.registerKeyword(parser);
        forInstructionSplit.registerKeyword(parser);
        inToken.registerKeyword(parser);
        ofToken.registerKeyword(parser);
        constToken.registerKeyword(parser);
        letToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;
        return forToken.can_parse(source, /\s|\(/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>)
    {
        source.skipWhitespace();

        const start = source.getPosition();
        if (!forToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'for'`, source.getPosition());
        }

        source.skipWhitespace();

        if (!openParen.parse(source))
        {
            return context.reportRecoverableError(`Expected '(' after 'for'`, source.getPosition());
        }

        source.skipWhitespace();

        // Look ahead to determine loop type
        const checkpoint = source.offset;
        const isForInOrOf = this.isForInOrOfPattern(source);
        source.offset = checkpoint; // Reset

        if (isForInOrOf)
        {
            return context.pass(this.parseForInOrOf(source, context, parser, start));
        }
        else
        {
            return context.pass(this.parseTraditionalFor(source, context, parser, start));
        }
    }

    private isForInOrOfPattern(source: StringCursor): boolean
    {
        // Check if starts with 'const' or 'let'
        if (!constToken.can_parse(source) && !letToken.can_parse(source))
        {
            return false;
        }

        // Skip past the const/let keyword
        const keyword = source.read(constToken.value) || source.read(letToken.value);
        if (!keyword) return false;

        source.skipWhitespace();

        // Get variable name using exec
        const varMatch = source.exec(/\w+/);
        if (!varMatch) return false;

        source.skipWhitespace();

        // Check for 'in' or 'of'
        return inToken.can_parse(source) || ofToken.can_parse(source);
    }

    private parseForInOrOf(source: StringCursor, context: ParseContext, parser: Parser<TType>, start: SourcePosition): PipelineRunResult<Partial<Located> & (ForInStatement | ForOfStatement)>
    {
        // Parse variable declaration (const/let identifier)
        let varName: string;

        source.skipWhitespace();
        if (!constToken.parse(source) && !letToken.parse(source))
        {
            return context.reportRecoverableError(`Expected 'const' or 'let' in for-in/for-of`, source.getPosition());
        }

        source.skipWhitespace();

        // Extract variable name using exec
        const varMatch = source.exec(/\w+/);
        if (!varMatch)
        {
            return context.reportRecoverableError(`Expected variable name in for-in/for-of`, source.getPosition());
        }

        varName = varMatch[0];
        source.skipWhitespace();

        // Check for 'in' or 'of'
        const isForIn = inToken.parse(source);
        const isForOf = !isForIn && ofToken.parse(source);

        if (!isForIn && !isForOf)
        {
            return context.reportRecoverableError(`Expected 'in' or 'of' in for loop`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse the iterable/object expression
        const expression = parser.parseExpression(source, context);
        if (!expression.success || !expression.output)
        {
            return context.reportRecoverableError(`Expected expression after '${isForIn ? 'in' : 'of'}' in for loop`, source.getPosition());
        }

        source.skipWhitespace();

        if (!closeParen.parse(source))
        {
            return context.reportRecoverableError(`Expected ')'`, source.getPosition());
        }

        source.skipWhitespace();

        // Parse body
        const body = asStatement(parser.parseStatement(source, context), context);
        if (!body.success || !body.output)
            return context.reportRecoverableError(`Expected statement after 'for in/of'`, source.getPosition());

        if (isForIn)
        {
            return context.pass({
                statementKind: 'for',
                loopType: 'for-in',
                variable: varName,
                object: expression.output,
                body: body.output,
                loc: { start, end: source.getPosition() }
            });
        }
        else
        {
            return context.pass({
                statementKind: 'for',
                loopType: 'for-of',
                variable: varName,
                iterable: expression.output,
                body: body.output,
                loc: { start, end: source.getPosition() }
            });
        }
    }

    private parseTraditionalFor(source: StringCursor, context: ParseContext, parser: Parser<TType>, start: SourcePosition): PipelineRunResult<Located & TraditionalForStatement>
    {
        source.skipWhitespace();

        // Parse initializer
        let initializer: Partial<Located> & Statement | undefined;
        if (!forInstructionSplit.can_parse(source))
        {
            const initializerResult = asStatement(parser.parseStatement(source, context), context);
            if (!initializerResult.success || !initializerResult.output)
                return context.reportRecoverableError(`Expected initializer statement in for loop`, source.getPosition());
            initializer = initializerResult.output;
        }
        else if (!forInstructionSplit.parse(source))
            return context.reportRecoverableError(`Expected ';' after for initializer`, source.getPosition());

        source.skipWhitespace();

        // Parse condition
        let condition: Located & ExpressionLite | undefined;
        if (!forInstructionSplit.can_parse(source))
        {
            const conditionResult = asExpression(parser.parseExpression(source, context), context);
            if (!conditionResult.success || !conditionResult.output)
                return context.reportRecoverableError(`Expected condition expression in for loop`, source.getPosition());
            condition = conditionResult.output;
            source.skipWhitespace();
            if (!forInstructionSplit.parse(source))
                return context.reportRecoverableError(`Expected ';' after for condition`, source.getPosition());
        }
        else if (!forInstructionSplit.parse(source))
            return context.reportRecoverableError(`Expected ';' after for condition`, source.getPosition());

        source.skipWhitespace();

        // Parse increment
        let increment: Located & ExpressionLite | undefined;
        if (!closeParen.can_parse(source))
        {
            const incrementResult = asExpression(parser.parseExpression(source, context), context);
            if (!incrementResult.success || !incrementResult.output)
                return context.reportRecoverableError(`Expected increment expression in for loop`, source.getPosition());
            increment = incrementResult.output;
            source.skipWhitespace();
            if (!closeParen.parse(source))
            {
                return context.reportRecoverableError(`Expected ')' but found '${source.char}'`, source.getPosition());
            }
        }
        else if (!closeParen.parse(source))
            return context.reportRecoverableError(`Expected ')' after for increment`, source.getPosition());

        source.skipWhitespace();

        // Parse body
        const body = asStatement(parser.parseStatement(source, context), context);
        if (!body.success || !body.output)
            return context.reportRecoverableError(`Expected statement after 'for'`, source.getPosition());

        return context.pass({
            statementKind: 'for',
            loopType: 'traditional',
            initializer,
            condition,
            increment,
            body: body.output,
            loc: { start, end: source.getPosition() }
        });
    }
}
