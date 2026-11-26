/**
 * Ownership Extension (stage 1: syntax only)
 *
 * `owned` is a scope modifier, like `async`: it marks the enclosing declaration as an ownership scope.
 *
 *     owned function build(): i32 { ... }
 *     owned class Buffer { ... }
 *     class Foo { owned run(): void { } }
 *
 * This stage only parses the modifier (and records it on the AST: `isOwned` on functions, `modifiers.isOwned`
 * on classes and methods). The analysis (moves, borrows) and the drop emission come in the next stages;
 * see OWNERSHIP_PLAN.md.
 */

import type { Extension } from '../shared/extension-loader.js';
import type { ParserPlugin } from '../shared/parser-plugin.js';
import type { Parser } from '../parser/parser.js';
import type { LocatedASTNode } from '../shared/extensions.js';
import { Token } from '../parser/helpers/token.js';
import type { PipelineContext, PipelineRunResult } from '../pipeline/types.js';

export const OWNED_MODIFIER = 'Owned';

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

/**
 * Root of the `ownership` phase (rule 7: one root per phase). For now it passes the program through untouched;
 * the move / borrow analysis hooks in here in the next stages.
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
        return context.pass(node);
    }
}

export const OwnershipExtension: Extension<any> = {
    metadata: {
        name: 'ownership',
        version: '0.1.0',
        description: 'Rust-style ownership: `owned` scopes (syntax only for now)',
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
        new OwnershipPhaseRoot(),
    ],
};

export default OwnershipExtension;
