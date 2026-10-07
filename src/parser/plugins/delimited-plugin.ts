import type { DelimitedOperator, ParamDescriptor } from '../../compiler/semantic/plugins/type-inference/_types.js';
import type { ParseContext } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import type { MatchingOperator, OperatorRegistry } from '../../shared/operator-registry.js';
import { CachedParserPlugin, type PostfixPlugin } from '../../shared/parser-plugin.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { commaToken } from './json-plugin.js';
import { type Parser, type StringCursor } from '../parser.js';
import { canParseDelimitedEnd, delimitedOperatorDelimiters, hasDelimitedEndAhead, parseDelimitedEnd } from './rest-parameters.js';
import { escapeRegex } from '../helpers/_uncategorized.js';
import { SpreadExpression } from '../expressions/index.js';

export class DelimitedPlugin<TNative = string> extends CachedParserPlugin<MatchingOperator<TNative, DelimitedOperator<TNative, ExpressionLite>>[], Located & ExpressionLite, TNative>
    implements PostfixPlugin<Located & ExpressionLite, TNative>
{
    readonly isPostfix = true;

    private operators?: OperatorRegistry<TNative>;

    initializeParser(parser: Parser<TNative>): void
    {
        this.operators = parser.options.operators!;
    }

    can_parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        previous?: Located & ExpressionLite,
        minPrecedence: number = 0,
    ): boolean
    {
        if (!previous)
            return false;

        const view = source.freeze();
        view.skipWhitespaceAndComments();
        const matches = this.operators?.can_parse<DelimitedOperator<TNative, ExpressionLite>>(view, context.currentMode);

        if (!matches?.length)
            return false;

        const eligible = matches?.map(group => ({
            ...group,
            operators: group.operators.filter(operator =>
                operator.type === 'delimited'
                && operator.precedence > minPrecedence
                && (!operator.appliesTo || operator.appliesTo(previous))
                && hasDelimitedEndAhead(
                    view,
                    operator.operator,
                    operator.parameters.length - 1,
                    operator.parameters.slice(1).map(parameter => parameter.rest === true),
                    parser,
                )
            )
        })).filter(group => group.operators.length > 0);

        this.addToCache(
            context.sourceFileName,
            source.offset,
            context.currentMode,
            eligible);
        return (eligible.length ?? 0) > 0;
    }

    parse(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        previous?: Located & ExpressionLite,
    )
    {
        if (!previous)
            return context.reportUnrecoverableError('Delimited operator requires a left operand', source.getPosition());
        const cachedOperators = this.getMatches!(context.sourceFileName, source.offset, context.currentMode);
        if (!cachedOperators)
            return context.reportUnrecoverableError('Cannot proceed without a cached delimited operator match', source.getPosition());

        source.skipWhitespaceAndComments();
        const start = source.getPosition();
        let matchingOperator: MatchingOperator<TNative, DelimitedOperator<TNative, ExpressionLite>> | undefined;
        for (const candidate of cachedOperators ?? [])
        {
            if (candidate.token.parse(source, candidate.follow))
            {
                matchingOperator = candidate;
                break;
            }
        }
        if (!matchingOperator)
            return context.reportUnrecoverableError('Could not parse delimited operator', source.getPosition());

        const operator = matchingOperator.operators.length === 1 ? matchingOperator.operators[0] : undefined;
        if (!operator?.combine)
            return context.reportUnrecoverableError(`Delimited operators ${matchingOperator.operators.map(o => o.operator).join(', ')} require a combine implementation`, source.getPosition());

        const parameters = operator.parameters.slice(1);
        const delimiters = delimitedOperatorDelimiters(operator.operator, parameters.length);
        if (!delimiters)
            return context.reportUnrecoverableError(`Invalid delimited operator '${operator.operator}'`, source.getPosition());

        const parts: (ExpressionLite | ExpressionLite[])[] = [];
        for (let partIndex = 0; partIndex < parameters.length; partIndex++)
        {
            const parameter = parameters[partIndex]!;
            const values: ExpressionLite[] = [];
            const end = delimiters.ends[partIndex]!;

            source.skipWhitespaceAndComments();
            if (!canParseDelimitedEnd(source, end))
            {
                const first = this.parsePart(source, context, parser, parameter);
                if (!first.success || !first.output)
                    return context.reportUnrecoverableError(`Expected expression in delimited operator`, source.getPosition());
                values.push(first.output as ExpressionLite);

                source.skipWhitespaceAndComments();
                while (parameter.rest && commaToken.parse(source))
                {
                    source.skipWhitespaceAndComments();

                    if (canParseDelimitedEnd(source, end))
                        break;

                    const value = this.parsePart(source, context, parser, parameter);
                    if (!value.success || !value.output)
                        return context.reportUnrecoverableError(`Expected expression after ','`, source.getPosition());
                    values.push(value.output as ExpressionLite);
                    source.skipWhitespaceAndComments();
                }
            }

            if (!end && parameter.rest)
                return context.reportUnrecoverableError('Invalid operator definition');

            if (end && !parseDelimitedEnd(source, end))
                return context.reportUnrecoverableError(`Expected delimiter '${end.value}'`, source.getPosition());
            parts.push(parameter.rest ? values : values[0]!);
        }

        const result = operator.combine(previous, ...parts as any);
        if (!result.loc)
            result.loc = { start, end: source.getPosition() };
        return context.pass(result);
    }

    private parsePart(
        source: StringCursor,
        context: ParseContext,
        parser: Parser<TNative>,
        parameter: ParamDescriptor<TNative>,
    )
    {
        if (parameter.parsingMode)
            parser.enterMode(parameter.parsingMode, context);

        try
        {
            const start = source.getPosition();
            const spread = parameter.rest && source.read('...');

            const result = parser.parseWithPostfix<ExpressionLite>(source, context, 1);

            if (!spread || !result.success)
                return result;

            return context.pass(new SpreadExpression(result.output!));
        }
        finally
        {
            if (parameter.parsingMode)
                parser.exitMode(parameter.parsingMode, context);
        }
    }
}
