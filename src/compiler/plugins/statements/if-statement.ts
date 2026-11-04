/**
 * If Statement Plugin
 * Parses: if condition { ... } else { ... }
 */


import { asExpression, asFailure, asStatement, ParseContext, type Parser, type StringCursor } from '../../../parser/parser.js';
import { Token } from '../../../parser/helpers/token.js';
import type { IfStatement, Statement } from '../../../parser/statements/index.js';
import type { ExpressionLite } from '../../../parser/expressions/expression.js';
import type { Located } from '../../../shared/extensions.js';
import { augmentResults } from '../../../pipeline/runner.js';
import type { NoPhaseSupport, PipelineContext, PipelineRunResult } from '../../../pipeline/types.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

const ifToken = new Token('if');
const elseToken = new Token('else');

export class IfStatementPlugin implements ParserWalkerPlugin<Located & IfStatement>
{

    can_walk(node: ExpressionLite | Statement): node is Located & IfStatement
    {
        return 'statementKind' in node && node.statementKind === 'if';
    }

    walk(statement: Located & IfStatement, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult
    {
        augmentResults(context, composer.walk(statement.condition, context, composer));
        augmentResults(context, composer.walk(statement.thenBranch, context, composer));
        if (statement.elseBranch)
            augmentResults(context, composer.walk(statement.elseBranch, context, composer));
        return context;
    }

    initializeParser(parser: Parser): void
    {
        ifToken.registerKeyword(parser);
        elseToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite): boolean
    {
        if (context.currentMode !== 'statements') return false;

        return ifToken.can_parse(source, /\s|\(/);
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser, previous?: ExpressionLite)
    {
        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();

        ifToken.parse(source);
        context.tokens.push({ start: start.offset, end: source.offset, type: 'keyword' })

        source.skipWhitespaceAndComments(context.tokens);

        // Condition (optional parens)
        const hasParens = source.read('(');
        source.skipWhitespaceAndComments(context.tokens);

        const condition = asExpression(parser.parseExpression(source, context), context);
        if (!condition.success || !condition.output)
            return asFailure(condition);

        source.skipWhitespaceAndComments(context.tokens);
        if (hasParens && !source.read(')'))
        {
            return context.reportRecoverableError(`Expected ')' but got '${source.char}'`, source.getPosition());
        }

        source.skipWhitespaceAndComments(context.tokens);

        // Then branch
        const thenBranch = asStatement(parser.parseStatement(source, context, 1), context);
        if (!thenBranch.success || !thenBranch.output)
            return asFailure(thenBranch);

        source.skipWhitespaceAndComments(context.tokens);

        // Optional else
        let elseBranch;
        if (source.read('else'))
        {
            source.skipWhitespaceAndComments(context.tokens);
            elseBranch = asStatement(parser.parseStatement(source, context, 1), context);
            if (!elseBranch.success || !elseBranch.output)
                return asFailure(elseBranch);
        }

        const statement: Located & IfStatement = {
            statementKind: 'if',
            condition: condition.output,
            thenBranch: thenBranch.output,
            elseBranch: elseBranch?.output,
            loc: { start: start, end: source.getPosition() }
        };

        return context.pass(statement);
    }
}
