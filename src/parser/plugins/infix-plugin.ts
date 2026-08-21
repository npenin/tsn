import { stringType, type InfixOperator, type Operator, type Type } from "../../compiler/semantic/plugins/type-inference/_types.js";
import type { LLVMIRType } from "../../llvm-adapter/llvm-ir-ast.js";
import type { ParseContext, PipelineRunResult } from "../../pipeline/types.js";
import type { Located } from "../../shared/extensions.js";
import type { MatchingOperator, OperatorRegistry } from "../../shared/operator-registry.js";
import type { ParserPlugin, PostfixPlugin } from "../../shared/parser-plugin.js";
import type { PluginType } from "../../shared/plugin.js";
import { BinaryExpression } from "../expressions/binary-expression.js";
import type { ExpressionLite } from "../expressions/expression.js";
import { Token } from "../helpers/token.js";
import { asExpression, type Parser, type StringCursor } from "../parser.js";
import type { Statement } from "../statements/index.js";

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
export class InfixPlugin<TExpression extends ExpressionLite = BinaryExpression, TType = string>
    implements PostfixPlugin<Located & TExpression, TType>
{
    readonly isPostfix = true;

    private operators?: OperatorRegistry<TType> | undefined;

    initializeParser(parser: Parser<TType>): void
    {
        this.operators = parser.options.operators!;
    }

    private cachedOperators: { offset: number, result: MatchingOperator<TType, InfixOperator<TType>>[] | undefined } | undefined;

    can_parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous: ExpressionLite | undefined, minPrecedence?: number | undefined): boolean
    {
        if (!previous) return false; // Binary operator must have a left operand
        // if (context.currentMode !== 'expressions') return false;

        const view = source.freeze();
        view.skipWhitespace();

        const allMatches = this.operators?.can_parse<InfixOperator<TType>>(view, context.currentMode);

        // Precedence gate, relocated here from findPostfixPlugin's old
        // external `plugin.leftBindingPower > minPrecedence` check. Same
        // comparison (`>`), preserving existing associativity behavior —
        // just evaluated per matched operator GROUP instead of against one
        // static value, since different symbols matched by this same
        // plugin instance can have entirely different precedence.
        const eligible = allMatches?.filter(group => group.operators.some(op => op.type === 'infix') && group.operators[0]!.precedence >= (minPrecedence ?? 0));

        this.cachedOperators = { offset: source.offset, result: eligible?.map(match => ({ ...match, operators: match.operators.filter(op => op.type === 'infix') })) };

        return (this.cachedOperators.result?.length ?? 0) > 0;
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<TType>, previous?: Located & (ExpressionLite) | undefined, minPrecedence: number = 0)
    {
        if (!this.cachedOperators)
            return context.reportUnrecoverableError('Cannot proceed further without a proper cache for infix operator parsing');
        if (this.cachedOperators.offset !== source.offset)
            return context.reportUnrecoverableError('Cannot proceed further. The cached offset is different from the current offset');

        source.skipWhitespace();
        const start = source.getPosition();
        let matchingOperator: MatchingOperator<TType, InfixOperator<TType>> | undefined;
        for (const operator of this.cachedOperators.result!)
        {
            if (operator.token.parse(source, operator.follow))
            {
                matchingOperator = operator;
                break;
            }
        }
        if (start.offset == source.offset)
            return context.reportUnrecoverableError('Cannot proceed further. No operator could parse the symbol ' + source.char);

        source.skipWhitespace();


        let associativity = matchingOperator!.operators[0]!.associativity;
        if (matchingOperator!.operators.some(o => o.type === 'infix' && o.associativity !== associativity))
            return context.reportUnrecoverableError('Mixed operator associativity for same symbol');

        let precedence = matchingOperator!.operators[0]!.precedence;
        if (matchingOperator!.operators.some(o => o.type === 'infix' && o.precedence !== precedence))
            return context.reportUnrecoverableError('Mixed operator precedence for same symbol');

        // For Pratt parsing: use the right binding power
        // Left-associative: use same precedence (so same-level ops associate left)
        // Right-associative: use precedence - 1 (so same-level ops associate right)
        const rightBindingPower = associativity === 'right'
            ? precedence - 1
            : precedence;

        // Call parseExpression for Pratt parsing with precedence
        // eslint-disable-next-line @typescript-eslint/no-explicit-any

        const rightMode = matchingOperator!.operators.reduce((previous, current, i) => i === 0 || previous === current.params[1]!.parsingMode ? current.params[1]!.parsingMode : undefined, undefined as string | undefined);

        if (rightMode)
            parser.enterMode(rightMode, context);
        const right = parser.parseWithPostfix<ExpressionLite>(source, context, rightBindingPower);
        if (previous === undefined || !right.success || !right.output)
            return context.reportUnrecoverableError("Left expression is required for binary operator", source.getPosition());

        if (rightMode)
            parser.exitMode(rightMode, context);

        if (matchingOperator?.operators.length === 1 && matchingOperator.operators[0]?.combine)
            return context.pass(matchingOperator.operators[0]?.combine(previous, right.output));

        return context.pass(Object.assign(
            new BinaryExpression<ExpressionLite>(previous, matchingOperator!.token.value, right.output) as unknown as TExpression,
            { loc: { start, end: source.getPosition() }, overloads: matchingOperator?.operators }));
    }
}