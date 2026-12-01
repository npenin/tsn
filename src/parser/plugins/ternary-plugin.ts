import { parseTernary, type TernaryParseHook } from './parse-hooks.js';
/**
 * Ternary Conditional Operator Plugin
 * Handles: condition ? trueValue : falseValue
 * This is a postfix plugin that matches `?` after an expression.
 */

import { asFailure, ParseContext, type Parser, type StringCursor } from '../parser.js';
import type { ExpressionLite } from '../expressions/expression.js';
import { TernaryExpression } from '../expressions/ternary-expression.js';
import { TernaryOperator } from '../expressions/ternary-operator.js';
import type { PostfixPlugin } from '../../shared/parser-plugin.js';
import { describeParsedNode } from '../../shared/parser-plugin.js';
import type { Located } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/index.js';
import { anyType, booleanType, unknownType, type Operator, type TernaryOperator as TernaryOperatorDeclaration } from '../../compiler/semantic/plugins/type-inference/_types.js';
import type { MatchingOperator, OperatorRegistry } from '../../shared/operator-registry.js';
import { commaToken } from '../helpers/punctuation.js';
import { restDelimiters } from './rest-parameters.js';


export const ternaryConditionOperator: Operator<any> = {
    operator: '?,:',
    tokenType: ['operator', 'operator'],
    associativity: 'left',
    type: 'delimited',
    kind: 'function',
    precedence: 2,
    follow: /(?![?.])/,
    parsingModes: ['expressions'],
    returnType: unknownType,
    parameters: [{
        name: 'condition',
        type: booleanType,
        optional: false,
    }, {
        name: 'trueCase',
        type: anyType,
        optional: false,
    }, {
        name: 'falseCase',
        type: anyType,
        optional: false,
    }],
    parse(_context, previous, trueExpr, falseExpr)
    {
        return Object.assign(new TernaryExpression<Located & (ExpressionLite)>(
            previous as any,
            TernaryOperator.Question,
            trueExpr as any,
            falseExpr as any
        ), { loc: { start: previous.loc?.start, end: falseExpr.loc?.end } }) as any;
    }
}

export class TernaryPlugin<TType = string> implements PostfixPlugin<TernaryExpression<any>, TType>
{
    readonly isPostfix = true;

    private operators?: OperatorRegistry<TType>;
    private cachedOperators: {
        offset: number;
        result: MatchingOperator<TType, TernaryOperatorDeclaration<TType, ExpressionLite>>[] | undefined;
    } | undefined;

    initializeParser(parser: Parser<TType>): void
    {
        this.operators = parser.options.operators!;
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite), minPrecedence: number = 0): boolean
    {
        if (context.currentMode !== 'expressions' || previous === undefined)
            return false;

        const view = source.freeze();
        view.skipWhitespaceAndComments(context.tokens);
        const allMatches = this.operators?.can_parse<TernaryOperatorDeclaration<TType, ExpressionLite>>(view, context.currentMode);
        const eligible = allMatches?.filter(group =>
            group.operators.some(operator => operator.type === 'ternary')
            && group.operators[0]!.precedence > minPrecedence
        );
        this.cachedOperators = {
            offset: source.offset,
            result: eligible?.map(match => ({
                ...match,
                operators: match.operators.filter(operator => operator.type === 'ternary')
            }))
        };
        return (this.cachedOperators.result?.length ?? 0) > 0;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite))
    {
        if (!this.cachedOperators || this.cachedOperators.offset !== source.offset)
            return context.reportUnrecoverableError('Cannot proceed without a cached ternary operator match', source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);
        const start = source.getPosition();
        let matchingOperator: MatchingOperator<TType, TernaryOperatorDeclaration<TType, ExpressionLite>> | undefined;
        for (const candidate of this.cachedOperators.result ?? [])
        {
            if (candidate.token.parse(source, candidate.follow))
            {
                matchingOperator = candidate;
                break;
            }
        }
        if (!previous || !matchingOperator)
            return context.reportUnrecoverableError(`Ternary operator requires a condition`, source.getPosition());

        const operator = matchingOperator.operators.length === 1 ? matchingOperator.operators[0] : undefined;
        const delimiters = operator ? restDelimiters(operator.operator, 1) : undefined;
        if (!delimiters)
            return context.reportUnrecoverableError(`Invalid ternary operator`, source.getPosition());

        source.skipWhitespaceAndComments(context.tokens);

        // Parse the true branch expression with higher binding power to avoid consuming the `:` 
        // We use precedence 0 to ensure we stop at `:`
        const trueExpressions: ExpressionLite[] = [];
        const trueExpr = parser.parseExpression(source, context, 1);
        if (!trueExpr.success || !trueExpr.output)
        {
            return asFailure(augmentResults(context, trueExpr));
        }
        trueExpressions.push(trueExpr.output);

        source.skipWhitespaceAndComments(context.tokens);

        while (!delimiters.ends[0]!.can_parse(source))
        {
            source.skipWhitespaceAndComments(context.tokens);

            const rest = parser.parseExpression(source, context, 1);
            if (!rest.success || !rest.output)
                throw new Error(`Expected expression after ',' in true branch`);

            trueExpressions.push(rest.output);
            source.skipWhitespaceAndComments(context.tokens);
            if (!commaToken.parse(source))
                throw new Error(`Expected ',' after expression in true branch`);
        }

        // Expect `:` separator
        if (!delimiters.ends[0]!.parse(source))
        {
            throw new Error(`Expected ':' after true branch of ternary`);
        }

        source.skipWhitespaceAndComments(context.tokens);

        // Parse the false branch expression with low binding power for right-associativity
        const falseExpressions: ExpressionLite[] = [];
        const falseExpr = parser.parseExpression(source, context, 1);
        if (!falseExpr.success || !falseExpr.output)
        {
            throw new Error(`Expected expression after ':'`);
        }
        falseExpressions.push(falseExpr.output);

        const operands = [previous, trueExpressions, falseExpressions];
        if (operator?.parse && operator.parameters.at(-1)?.rest)
        {
            while (!delimiters.ends[0]!.can_parse(source) && commaToken.parse(source))
            {
                source.skipWhitespaceAndComments(context.tokens);

                const rest = parser.parseExpression(source, context, 1);
                if (!rest.success || !rest.output)
                    throw new Error(`Expected expression after ','`);

                falseExpressions.push(rest.output);
                source.skipWhitespaceAndComments(context.tokens);
            }

            return context.pass(parseTernary(operator as unknown as TernaryParseHook, context, operands[0], operands[1], operands[2]) as any);
        }

        // Create the ternary expression
        return context.pass(Object.assign(new TernaryExpression<Located & (ExpressionLite)>(
            previous,
            TernaryOperator.Question,
            trueExpr.output as any,
            falseExpr.output as any
        ), { loc: { start: start, end: falseExpr.output.loc.end }, overloads: matchingOperator.operators }));
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite), minPrecedence?: number): string
    {
        const view = source.freeze();
        view.skipWhitespaceAndComments(context.tokens);
        const matches = this.operators?.can_parse<TernaryOperatorDeclaration<TType, ExpressionLite>>(view, context.currentMode!) ?? [];
        if (!matches.length)
            return `no ternary operator matches '${source.char}' in mode '${context.currentMode}' at offset ${source.offset}`;
        const claims = matches.map(match =>
        {
            const first = match.operators[0]!;
            return `'${match.token.value}' with ${match.operators.length} overload(s) (precedence ${first.precedence}, modes [${first.parsingModes.join(', ')}]${minPrecedence !== undefined ? `, minPrecedence ${minPrecedence}` : ''})`;
        }).join('; ');
        return `live operator lookup in mode '${context.currentMode}' after ${describeParsedNode(previous)}: ${claims}`;
    }
}
