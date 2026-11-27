/**
 * Ownership Extension (stage 1: syntax only)
 *
 * `owned` is a scope modifier, like `async`: it marks the enclosing declaration as an ownership scope.
 *
 *     owned function build(): i32 { ... }
 *     owned class Buffer { ... }
 *     class Foo { owned run(): void { } }
 *
 * Inside such a scope, `move`, `borrow`, `borrow readonly`, `clone` and `drop` are prefix operators:
 *
 *     let b = move a;
 *
 * In an owned scope a bare use of a native-class object moves it, and using it afterwards is an error; instances of a
 * `copy native class` are duplicated instead. Locals that cannot be shared are freed at scope end, and `drop a` frees
 * early. Borrows and `clone` only evaluate to their operand for now. See `ownership-analysis.ts` and OWNERSHIP_PLAN.md.
 */

import type { Extension } from '../shared/extension-loader.js';
import type { ParserPlugin } from '../shared/parser-plugin.js';
import type { Parser } from '../parser/parser.js';
import type { LocatedASTNode } from '../shared/extensions.js';
import { Token } from '../parser/helpers/token.js';
import type { PipelineContext, PipelineRunResult } from '../pipeline/types.js';
import { PrefixPlugin } from '../parser/plugins/prefix-plugin.js';
import type { ParseContext } from '../parser/parser.js';
import type { Operator } from '../compiler/semantic/plugins/type-inference/_types.js';
import { isInModifierScope } from '../shared/modifier-scope.js';
import { operatorPlugin } from '../shared/operator-registry.js';
import { analyseOwnership } from '../compiler/semantic/ownership-analysis.js';

export const OWNED_MODIFIER = 'Owned';
export const COPY_MODIFIER = 'Copy';

/** The scopes (`parser.modifiersByScope` keys) that accept `owned`. */
export const OWNED_SCOPES = ['function', 'class', 'class-method'] as const;

/**
 * Registers the `owned` modifier on the parser. It never matches anything itself: the declaration plugins
 * (function, class, method) read the modifier through `parser.modifiersByScope`.
 */
export class OwnedModifierPlugin implements ParserPlugin<LocatedASTNode, any>
{
    initializeParser(parser: Parser<any>): void
    {
        parser.registerScopedModifier({ modifier: OWNED_MODIFIER, token: new Token('owned') }, ...OWNED_SCOPES);
        parser.registerScopedModifier({ modifier: COPY_MODIFIER, token: new Token('copy') }, 'class');
        parser.nonReservedKeywords.add('copy');
        // `owned` stays a valid identifier everywhere else
        parser.nonReservedKeywords.add('owned');
    }

    can_parse(): boolean
    {
        return false;
    }

    parse(): never
    {
        throw new Error('OwnedModifierPlugin only registers a modifier; it never parses');
    }
}

/** Parsing mode of the ownership operators: not a real mode, so they are invisible outside `owned` scopes. */
export const OWNED_EXPRESSIONS_MODE = 'owned-expressions';

// an operand must follow on the same word boundary: `drop(x)`, `move = 1` and `clone as T` keep the identifier
const operand = '(?=\\s+(?!(?:as|in|instanceof|satisfies|is)\\b)[A-Za-z_$])';

function ownershipOperator(symbol: string, follow: string): Operator<any>
{
    return {
        operator: symbol,
        follow: new RegExp(follow),
        type: 'prefix',
        associativity: 'right',
        precedence: 90,
        parsingModes: [OWNED_EXPRESSIONS_MODE],
        tokenType: 'keyword',
        kind: 'function',
        typeParams: [{ kind: 'typeParam', name: 'T' }],
        parameters: [{ name: 'value', type: { kind: 'typeRef', name: 'T' } }],
        returnType: { kind: 'typeRef', name: 'T' },
        // no ownership semantics yet: the value is the operand's
        emit: (_context: unknown, value: unknown) => value,
    } as unknown as Operator<any>;
}

export const ownershipOperators: Operator<any>[] = [
    ownershipOperator('move', operand),
    // `borrow readonly` is one symbol (a single space); plain `borrow` must not swallow its first word
    ownershipOperator('borrow readonly', operand),
    ownershipOperator('borrow', '(?!\\s+readonly\\b)' + operand),
    ownershipOperator('clone', operand),
    ownershipOperator('drop', operand),
];

/** Parses the ownership operators, inside `owned` scopes only. Walking `UnaryExpression` stays with `PrefixPlugin`. */
export class OwnedOperatorPlugin extends PrefixPlugin<any, any>
{
    /** wins over `IdentifierPlugin` (-1): inside an owned scope these words are operators */
    readonly precedence = 0;

    protected override operatorMode(context: ParseContext, parser: Parser<any>): string | undefined
    {
        return context.currentMode === 'expressions' && isInModifierScope(parser, OWNED_MODIFIER) ? OWNED_EXPRESSIONS_MODE : undefined;
    }

    override can_walk(_node: any): _node is any
    {
        return false;
    }
}

/**
 * Root of the `ownership` phase (rule 7: one root per phase): moves, copies and drops (`ownership-analysis.ts`).
 */
export class OwnershipPhaseRoot
{
    readonly phaseRoot = 'ownership';

    can_ownership(node: unknown, context: PipelineContext<'ownership'>): boolean
    {
        return context.currentPhase === 'ownership' && !!node && typeof node === 'object' && 'statementKind' in node && node.statementKind === 'program';
    }

    ownership(node: LocatedASTNode, context: PipelineContext<'ownership'>): PipelineRunResult<LocatedASTNode>
    {
        analyseOwnership(node, (message, loc) => context.reportRecoverableError(message, loc));
        return context.pass(node);
    }
}

export const OwnershipExtension: Extension<any> = {
    metadata: {
        name: 'ownership',
        version: '0.1.0',
        description: 'Rust-style ownership: `owned` scopes and operators (syntax only for now)',
    },
    // After type inference and before the target: the analysis sees the user's AST before any backend lowering rewrites it
    // (better spans, no desugared moves). `before-target` is the shared anchor, so this extension names no backend phase
    // and works with any backend that starts after the anchor. Without the anchor the slot would depend on registration order.
    phases: [
        { name: 'inferType', enabled: true },
        { name: 'ownership', enabled: true },
        { name: 'before-target', enabled: true },
    ],
    plugins: [
        new OwnedModifierPlugin(),
        operatorPlugin(...ownershipOperators),
        new OwnedOperatorPlugin(),
        new OwnershipPhaseRoot(),
    ],
};

export default OwnershipExtension;
