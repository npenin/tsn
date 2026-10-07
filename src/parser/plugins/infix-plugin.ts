import { stringType, type InfixOperator, type Operator, type Type, type TypeReference } from "../../compiler/semantic/plugins/type-inference/_types.js";
import { formatType } from "../../compiler/semantic/plugins/type-inference/_type-match.js";
import type { LLVMIRType } from "../../llvm-adapter/llvm-ir-ast.js";
import { augmentResults } from "../../pipeline/index.js";
import type { ParseContext, PipelineRunResult } from "../../pipeline/types.js";
import type { NoPhaseSupport, PipelineContext } from "../../pipeline/types.js";
import type { Located } from "../../shared/extensions.js";
import type { MatchingOperator, OperatorRegistry } from "../../shared/operator-registry.js";
import { CachedParserPlugin, type ParserPlugin, type PostfixPlugin } from "../../shared/parser-plugin.js";
import type { PluginType } from "../../shared/plugin.js";
import { BinaryExpression } from "../expressions/binary-expression.js";
import { ExpressionType } from "../expressions/expression-type.js";
import type { ExpressionLite } from "../expressions/expression.js";
import { ParameterExpression } from "../expressions/index.js";
import { Token } from "../helpers/token.js";
import { asExpression, type Parser, type StringCursor } from "../parser.js";
import type { Statement } from "../statements/index.js";
import type { SourceSpan } from "../types.js";
import { commaToken } from "./json-plugin.js";
import { restDelimiters } from './rest-parameters.js';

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
export class InfixPlugin<TExpression extends ExpressionLite = BinaryExpression, TNative = string>
    extends CachedParserPlugin<MatchingOperator<TNative, InfixOperator<TNative, ExpressionLite>>[], TExpression, TNative>
    implements PostfixPlugin<Located & TExpression, TNative>
{
    readonly isPostfix = true;

    private operators?: OperatorRegistry<TNative> | undefined;

    initializeParser(parser: Parser<TNative>): void
    {
        this.operators = parser.options.operators!;
    }

    can_walk(node: ExpressionLite | Statement): node is BinaryExpression<ExpressionLite>
    {
        return 'type' in node && node.type === ExpressionType.BinaryExpression;
    }

    walk(expression: BinaryExpression<ExpressionLite>, context: PipelineContext<any>, composer: NoPhaseSupport<ExpressionLite | Statement>): PipelineRunResult<any>
    {
        augmentResults(context, composer.walk(expression.left, context, composer));
        return augmentResults(context, composer.walk(expression.right, context, composer));
    }

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous: ExpressionLite | undefined, minPrecedence?: number | undefined): boolean
    {
        if (!previous) return false; // Binary operator must have a left operand
        // if (context.currentMode !== 'expressions') return false;

        if (this.getMatches(context.sourceFileName, source.offset, context.currentMode))
            return true;

        const view = source.freeze();
        view.skipWhitespaceAndComments();

        const allMatches = this.operators?.can_parse<InfixOperator<TNative, ExpressionLite>>(view, context.currentMode);

        if (!allMatches?.length)
            return false;
        // Precedence gate, relocated here from findPostfixPlugin's old
        // external `plugin.leftBindingPower > minPrecedence` check. Same
        // comparison (`>`), preserving existing associativity behavior —
        // just evaluated per matched operator GROUP instead of against one
        // static value, since different symbols matched by this same
        // plugin instance can have entirely different precedence.
        // const eligible = allMatches.filter(group => group.operators.some(op => op.type === 'infix') && group.operators[0]!.precedence >= (minPrecedence ?? 0));

        const result = allMatches.map(match => ({ ...match, operators: match.operators.filter(op => op.type === 'infix' && op.precedence > (minPrecedence ?? 0)) }));

        if (result.length && result.some(m => m.operators.length))
        {
            this.addToCache(context.sourceFileName, source.offset, context.currentMode, result);

            return true;
        }
        return false;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: (ExpressionLite) | undefined, minPrecedence: number = 0)
    {
        // if (this.cachedOperators.offset !== source.offset)
        //     return context.reportUnrecoverableError('Cannot proceed further. The cached offset is different from the current offset');
        const cachedOperators = this.getMatches(context.sourceFileName, source.offset, context.currentMode)
        if (!cachedOperators)
            return context.reportUnrecoverableError('Cannot proceed further without a proper cache for infix operator parsing');

        source.skipWhitespaceAndComments();
        const start = source.getPosition();
        let matchingOperator: MatchingOperator<TNative, InfixOperator<TNative, ExpressionLite>> | undefined;
        for (const operator of cachedOperators)
        {
            if (operator.token.parse(source, operator.follow))
            {
                matchingOperator = operator;
                break;
            }
        }
        if (start.offset == source.offset)
            return context.reportUnrecoverableError('Cannot proceed further. No operator could parse the symbol ' + source.char);

        source.skipWhitespaceAndComments();


        let associativity = matchingOperator!.operators[0]!.associativity;
        if (matchingOperator!.operators.some(o => o.type === 'infix' && o.associativity !== associativity))
            return context.reportUnrecoverableError('Mixed operator associativity for same symbol');

        let precedence = matchingOperator!.operators[0]!.precedence;
        if (matchingOperator!.operators.some(o => o.type === 'infix' && o.precedence !== precedence))
            return context.reportUnrecoverableError('Mixed operator precedence for same symbol');

        // Pratt parser binding powers:
        // - left-associative operators stop before binding a same-precedence op on the RHS
        //   so a + b + c becomes (a + b) + c
        // - right-associative operators allow the same precedence on the RHS
        //   so a ** b ** c becomes a ** (b ** c)
        const rightBindingPower = associativity === 'right'
            ? precedence
            : precedence + 1;

        // Call parseExpression for Pratt parsing with precedence
        // eslint-disable-next-line @typescript-eslint/no-explicit-any

        const rightMode = matchingOperator!.operators.reduce((previous, current, i) => i === 0 || previous === current.parameters[1]!.parsingMode ? current.parameters[1]!.parsingMode : undefined, undefined as string | undefined);

        if (rightMode)
            parser.enterMode(rightMode, context);

        if (previous === undefined)
            return context.reportUnrecoverableError("Left expression is required for binary operator", source.getPosition());

        const right = parser.parseWithPostfix<ExpressionLite>(source, context, rightBindingPower);
        augmentResults(context, right);
        if (rightMode)
            parser.exitMode(rightMode, context);
        if (!right.success || !right.output)
            return context;


        const operator = matchingOperator?.operators.length === 1 ? matchingOperator.operators[0] : undefined;
        if (operator && operator!.parameters[0]?.parsingMode !== context.currentMode && (previous as unknown as Type<TNative>).kind === 'typeRef')
            previous = Object.assign(new ParameterExpression((previous as any as TypeReference<TNative>).name), { loc: previous.loc as SourceSpan });

        const operands = [previous, right.output];

        const restCount = operator?.parameters.filter(param => param.rest).length ?? 0;
        const delimiters = operator ? restDelimiters(operator.operator, restCount) : undefined;
        if (operator?.combine && delimiters)
        {
            while (!delimiters.ends[0]!.can_parse(source) && commaToken.parse(source))
            {
                source.skipWhitespaceAndComments();

                const rest = parser.parseWithPostfix<ExpressionLite>(source, context, rightBindingPower);
                augmentResults(context, rest);
                if (!rest.success || !rest.output)
                    return context.reportUnrecoverableError(`Expected expression after ','`, source.getPosition());

                operands.push(rest.output);
                source.skipWhitespaceAndComments();
            }
            return context.pass(operator.combine(...operands as any));
        }

        return context.pass(Object.assign(
            new BinaryExpression<ExpressionLite>(previous, matchingOperator!.token.value, right.output) as unknown as TExpression,
            { loc: { start, end: source.getPosition() }, overloads: matchingOperator?.operators }));
    }

    describeMatch(source: StringCursor, context: ParseContext, parser: Parser<TNative>, previous?: (ExpressionLite) | undefined, minPrecedence?: number): string
    {
        const cached = this.getMatches(context.sourceFileName, source.offset, context.currentMode);
        const view = source.freeze();
        view.skipWhitespaceAndComments();
        const live = this.operators?.can_parse<InfixOperator<TNative, ExpressionLite>>(view, context.currentMode) ?? [];
        const matches = cached ?? live;
        if (!matches.length)
            return `no infix operator matches '${source.char}' in mode '${context.currentMode}' at offset ${source.offset}`;

        const origin = cached
            ? `from cache for '${context.sourceFileName}' at offset ${source.offset} in mode '${context.currentMode}' (cached during an earlier lookup with a possibly different minPrecedence)`
            : `live operator lookup in mode '${context.currentMode}'`;
        const claims = matches.filter(match => match.operators.length).map(match =>
        {
            const first = match.operators[0]!;
            return `'${match.token.value}' with ${match.operators.length} overload(s) e.g. ${formatType(first)} (precedence ${first.precedence}, ${first.associativity}-associative, modes [${first.parsingModes.join(', ')}]${minPrecedence !== undefined ? `, minPrecedence ${minPrecedence}` : ''})`;
        }).join('; ') || '<cached groups are all empty>';
        return `${origin}: ${claims}`;
    }
}