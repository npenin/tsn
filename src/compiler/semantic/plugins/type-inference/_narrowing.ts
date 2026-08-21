
// ════════════════════════════════════════════════════════════════════
//  Narrowing
//  Structurally, narrowing IS union filtering — the same operation
//  Mandatory<T>/Excludes<T,U> already do, just expressed directly rather
//  than through a ConditionalType. `x === undefined` narrows the true
//  branch to "the member(s) equal to undefined" and the false branch to
//  "everything else" — that's exactly what these two helpers compute.
// ════════════════════════════════════════════════════════════════════

import { isAssignableTo, typesEqual, unionOf } from "./_type-match.js";
import { undefinedType, type Operator, type Type } from "./_types.js";

export const operators = [
    {
        operator: '===',
        type: 'infix',
        associativity: 'left',
        parsingModes: ['expressions'],
        precedence: 45,
        params: [{
            name: 'left',
            type: undefinedType,
            optional: false,
            rest: false
        }, {
            name: 'right',
            type: { kind: 'typeRef', name: 'T' },
            optional: false,
            rest: false
        }],
        typeParams: [{ name: 'T' }],
        commutative: true,
        associative: true,
        distributive: false,
        kind: 'function',
        returnType: { kind: 'conditional', checkType: { kind: 'typeRef', name: 'T' }, extendsType: undefinedType, falseType: { kind: 'typeRef', name: 'T' }, trueType: undefinedType },
        narrow: (leftType, _rightType, leftKey) => leftKey ? absenceFact(leftKey, leftType, false) : undefined,
    },
] satisfies Operator<any>[]

/** Removes every union member exactly equal to `toExclude` (e.g. drop `undefined`). */
export function excludeFromUnion<Kind>(type: Type<Kind>, toExclude: Type<Kind>): Type<Kind>
{
    const members = type.kind === "union" ? type.members : [type];
    return unionOf(members.filter(m => !typesEqual(m, toExclude)));
}

/** Keeps only union members exactly equal to `toPick` (e.g. isolate `undefined`).
 *  Falls back to `toPick` itself if the union didn't literally contain it —
 *  still a sound narrowing (e.g. narrowing an `unknown`-typed value against
 *  `undefined` should still yield `undefined`, not an empty result). */
function pickFromUnion<Kind>(type: Type<Kind>, toPick: Type<Kind>): Type<Kind>
{
    const members = type.kind === "union" ? type.members : [type];
    const kept = members.filter(m => typesEqual(m, toPick));
    return kept.length ? unionOf(kept) : toPick;
}

/** `x instanceof C` true-branch: keep union members assignable to `target`.
 *  Falls back to `target` itself if nothing in the union qualifies (the
 *  static type may just not be precise enough to express the narrowing —
 *  still sound, just less informative than filtering an existing member). */
function narrowToAssignable<Kind>(type: Type<Kind>, target: Type<Kind>): Type<Kind>
{
    const members = type.kind === "union" ? type.members : [type];
    const kept = members.filter(m => isAssignableTo(m, target));
    return kept.length ? unionOf(kept) : target;
}

/** `x instanceof C` false-branch: only prune a member that's an EXACT match
 *  for `target` — pruning anything merely *assignable* to target would be
 *  unsound (a member that's a broader supertype could still, at runtime,
 *  not be `target` specifically, so it must stay in the false branch). */
function excludeExactMatch<Kind>(type: Type<Kind>, target: Type<Kind>): Type<Kind>
{
    const members = type.kind === "union" ? type.members : [type];
    return unionOf(members.filter(m => !typesEqual(m, target)));
}

/**
 * A single narrowing fact about one variable/reference: what its type is
 * known to be if the producing expression evaluates true, and (where
 * computable) false. Plugins that recognize a narrowing-worthy shape while
 * inferring THEMSELVES (a `!==` comparison, `instanceof`, a call to a
 * function with a predicate return type, `!`) push these via
 * `context.currentScope.addUpcomingFact(...)`. Nothing here needs to
 * re-detect what kind of expression produced a fact — that's the whole
 * point: generation stays local to the plugin that already knows its own
 * shape, application is generic and shape-agnostic.
 */
export interface NarrowingFact<Kind>
{
    key: string;
    whenTrue: Type<Kind>;
    whenFalse: Type<Kind>;
}

/** For `x === undefined` / `x !== undefined` (null included) — call from
 *  whichever plugin infers that comparison, once it already knows `key` is
 *  the narrowable side and `currentType` is its type before narrowing. */
export function absenceFact<Kind>(key: string, currentType: Type<Kind>, negated: boolean): NarrowingFact<Kind>
{
    const excluded = excludeFromUnion(currentType, undefinedType);
    const picked = pickFromUnion(currentType, undefinedType);
    return negated
        ? { key, whenTrue: excluded, whenFalse: picked }
        : { key, whenTrue: picked, whenFalse: excluded };
}

/** For `x instanceof C` — call from the instanceof plugin once it has
 *  `classType` resolved. */
export function instanceOfFact<Kind>(key: string, currentType: Type<Kind>, classType: Type<Kind>): NarrowingFact<Kind>
{
    return {
        key,
        whenTrue: narrowToAssignable(currentType, classType),
        whenFalse: excludeExactMatch(currentType, classType),
    };
}

/** For a call to a function whose returnType is a PredicateType (`x is T`).
 *  whenFalse is genuinely unknown for a general predicate (it only asserts
 *  what's true when it returns true) — "no change" (the current type) is
 *  the sound default here, not a guess. */
export function predicateFact<Kind>(key: string, currentType: Type<Kind>, narrowedType: Type<Kind>): NarrowingFact<Kind>
{
    return { key, whenTrue: narrowedType, whenFalse: currentType };
}

/** Swaps whenTrue/whenFalse on every fact — for `!`: after inferring its
 *  operand, take whatever facts the operand pushed, invert them, and
 *  re-push the inverted set as this `!` expression's own upcoming facts. */
export function invertFacts<Kind>(facts: NarrowingFact<Kind>[]): NarrowingFact<Kind>[]
{
    return facts.map(f => ({ key: f.key, whenTrue: f.whenFalse, whenFalse: f.whenTrue }));
}

/**
 * Registers the `side` (whenTrue or whenFalse) of every fact into a fresh
 * scope for `node`, shadowing whatever's in the enclosing scope for its
 * duration. Caller is responsible for walking `node` and then calling
 * context.exitScope(node) — kept separate so the walker call in between
 * runs with the narrowed types actually in effect. Used identically by
 * `&&` (whenTrue on the right operand), `||` (whenFalse), `if` (whenTrue on
 * the then-branch, whenFalse on the else-branch/post-guard-clause code),
 * and ternary — none of them need to know what produced the facts.
 *
 * ADAPT: `context`'s shape here is a minimal structural guess
 * (enterScope/registerVariable/getVariable) — adjust to your actual
 * TypeInferenceContext interface if the method names differ.
 */
export function applyFacts<Kind>(
    context: {
        enterScope(node: unknown): void;
        registerVariable(v: { name: string; type: Type<Kind>; mutable: boolean; exported: boolean }): void;
        getVariable?(name: string): { mutable?: boolean } | undefined;
    },
    node: unknown,
    facts: NarrowingFact<Kind>[],
    side: "whenTrue" | "whenFalse",
): void
{
    context.enterScope(node);
    for (const fact of facts)
    {
        const existing = context.getVariable?.(fact.key);
        context.registerVariable({
            name: fact.key,
            type: fact[side],
            mutable: existing?.mutable ?? false,
            exported: false,
        });
    }
}

