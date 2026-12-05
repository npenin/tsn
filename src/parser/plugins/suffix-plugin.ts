import { formatType } from "../../compiler/semantic/plugins/type-inference/_type-match.js";
import type { SuffixOperator } from "../../compiler/semantic/plugins/type-inference/_types.js";
import type { TokenType } from "../../shared/token-type.js";
import type { Located } from "../../shared/extensions.js";
import type { MatchingOperator, OperatorRegistry } from "../../shared/operator-registry.js";
import { describeParsedNode, type PostfixPlugin } from "../../shared/parser-plugin.js";
import type { ExpressionLite } from "../expressions/expression.js";
import { UnaryExpression } from "../expressions/index.js";
import { Token } from "../helpers/token.js";
import { ParseContext, type Parser, type StringCursor } from "../parser.js";

/**
 * Abstract class for infix (binary) operators with Pratt parsing support.
 * ONE instance handles every infix symbol via the registry — precedence is
 * looked up per matched operator, not fixed on the plugin. That's why this
 * now implements PostfixPlugin (isPostfixPlugin marker + a can_parse that
 * takes minPrecedence) instead of a plain ParserPlugin with no precedence
 * awareness at all: findPostfixPlugin needs SOME way to recognize this as
 * Pratt-precedence-participating and to gate it correctly, and since there's
 * no single fixed precedence to expose statically, the gating has to happen
 * inside can_parse, once the actual matched operator(s) are known.
 */
export class SuffixPlugin<TExpression extends ExpressionLite = UnaryExpression, TType = string>
    implements PostfixPlugin<Located & TExpression, TType>
{
    readonly isPostfix = true;

    private operators?: OperatorRegistry<TType> | undefined;

    initializeParser(parser: Parser<TType>): void
    {
        this.operators = parser.options.operators!;
    }

    private cachedOperators: { offset: number, result: MatchingOperator<TType, SuffixOperator<TType, ExpressionLite>>[] | undefined } | undefined;

    getMatches()
    {
        return this.cachedOperators!.result!;
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous: ExpressionLite | undefined, minPrecedence: number | undefined): boolean
    {
        if (!previous) return false; // Binary operator must have a left operand

        const allMatches = this.operators?.can_parse<SuffixOperator<TType, ExpressionLite>>(source, context.currentMode!);

        // Precedence gate, relocated here from findPostfixPlugin's old
        // external `plugin.leftBindingPower > minPrecedence` check. Same
        // comparison (`>`), preserving existing associativity behavior —
        // just evaluated per matched operator GROUP instead of against one
        // static value, since different symbols matched by this same
        // plugin instance can have entirely different precedence.
        const eligible = allMatches?.filter(group => group.operators.some(op => op.type == 'suffix') && group.operators[0]!.precedence > (minPrecedence ?? 0));

        this.cachedOperators = { offset: source.offset, result: eligible?.map(match => ({ ...match, operators: match.operators.filter(op => op.type === 'suffix') })) };

        return (this.cachedOperators.result?.length ?? 0) > 0;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite) | undefined, minPrecedence: number | undefined = 0)
    {
        if (!this.cachedOperators)
            return context.reportUnrecoverableError('Cannot proceed further without a proper cache for infix operator parsing');
        if (this.cachedOperators.offset !== source.offset)
            return context.reportUnrecoverableError('Cannot proceed further. The cached offset is different from the current offset');

        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();
        let matchingOperator: MatchingOperator<TType, SuffixOperator<TType, ExpressionLite>>;
        let firstToken: Token | undefined;
        for (const operator of this.cachedOperators.result!)
        {
            if (operator.token.parse(source, operator.follow))
            {
                context.tokens.push({ start: start.offset, end: source.offset, type: operator.operators[0]!.tokenType as keyof typeof TokenType })
                matchingOperator = operator;
                break;
            }
        }
        if (start.offset == source.offset)
            return context.reportUnrecoverableError('Cannot proceed further. No operator could parse the symbol ' + source.char);

        source.skipWhitespaceAndComments(context.tokens);


        let associativity = matchingOperator!.operators[0]!.associativity;
        if (matchingOperator!.operators.some(o => o.type === 'suffix' && o.associativity !== associativity))
            return context.reportUnrecoverableError('Mixed operator associativity for same symbol');

        let precedence = matchingOperator!.operators[0]!.precedence;
        if (matchingOperator!.operators.some(o => o.type === 'suffix' && o.precedence !== precedence))
            return context.reportUnrecoverableError('Mixed operator precedence for same symbol');

        // Call parseExpression for Pratt parsing with precedence
        if (previous === undefined)
            return context.reportUnrecoverableError("Left expression is required for suffix operator", source.getPosition());

        return context.pass(Object.assign(
            new UnaryExpression(previous, matchingOperator!.token.value, false) as unknown as TExpression,
            { loc: { start, end: source.getPosition() }, overloads: matchingOperator!.operators }));
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite) | undefined, minPrecedence?: number): string
    {
        const matches = this.operators?.can_parse<SuffixOperator<TType, ExpressionLite>>(source, context.currentMode) ?? [];
        if (!matches.length)
            return `no suffix operator matches '${source.char}' in mode '${context.currentMode}' at offset ${source.offset}`;
        const claims = matches.map(match =>
        {
            const first = match.operators[0]!;
            return `'${match.token.value}' with ${match.operators.length} overload(s) e.g. ${formatType(first)} (precedence ${first.precedence}, modes [${first.parsingModes.join(', ')}]${minPrecedence !== undefined ? `, minPrecedence ${minPrecedence}` : ''})`;
        }).join('; ');
        return `live operator lookup in mode '${context.currentMode}' after ${describeParsedNode(previous)}: ${claims}`;
    }
}