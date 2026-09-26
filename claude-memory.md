# TypeScript → LLVM Compiler: Type System, Operators, Narrowing — Context Handoff

I'm building a compiler that targets LLVM IR, written in TypeScript, with a Pratt parser and a
plugin-based architecture (`extendWalker`) for both parsing and type inference. This document
summarizes an extended design/debugging conversation covering the type system, generics,
operator dispatch, and control-flow narrowing. Use it as context to continue from where this
left off — it captures decisions made, bugs fixed (don't reintroduce them), and open items.

## Core architecture

- **Type representation**: `Type<Kind>` in `_types.ts` is a large discriminated union: `primitive`,
  `native`, `literal`, `object`, `function`, `class`, `typeParam`, `generic`, `union`,
  `intersection`, `tuple`, `enum`, `typeRef`, `conditional`, `infer`, `predicate`. All the core
  algebra (`typesEqual`, `isAssignableTo`, `subst`, `findOverload`, etc.) lives in `typecheck.ts`
  and switches exhaustively on `.kind`.
- **Plugins**: parsing and type inference are both done via a common `extendWalker` factory —
  register a phase name (`'inferType'`, `'narrowKey'`, etc.), a type-guard predicate, and a handler
  function; the analyzer dispatches to whichever plugin's predicate matches. This is the pattern
  used throughout (`TypeInferenceClassDeclarationPlugin`, `TypeInferenceIfStatementWalkerPlugin`,
  `TypeInferenceBinaryExpressionWalkerPlugin`, etc.).
- **Operators are data, not classes.** `Operator<Kind>` (in `_types.ts`) is a discriminated union
  over `type: 'implicit' | 'explicit' | 'prefix' | 'suffix' | 'infix'`, each extending
  `BaseOperator` (`operator: string`, `precedence`, `parsingModes: string[]`, optional hooks —
  see below). One generic `InfixPlugin`/prefix-plugin parses *every* operator of that shape by
  consulting a shared `OperatorRegistry`, rather than one hardcoded plugin class per symbol.

## Core principle established over this conversation (apply it going forward)

**An operator/expression-kind's own semantics should be declared ON the operator/plugin, not
re-detected by a generic dispatcher pattern-matching symbols or AST shapes.** This came up
repeatedly and each time the "generic + declarative hook" version won over "centralized
if/else on `.operator === 'X'`":

- `replace?(context, ...args)` — how an operator desugars (compound assignment → `left = left op
  right`, cast operators, etc.)
- `combine?(left, right)` (user's naming; I called it `buildType`) — how a type-position operator
  (`|`, `&`) combines two `Type`s into one, at parse time, no context needed
- `narrow?(leftType, rightType, leftKey, rightKey) => NarrowingFact | undefined` — what a TRUE
  result of this operator implies about operand types (see Narrowing below)
- `shortCircuit?: 'whenTrue' | 'whenFalse'` — marks `&&`/`||`-shaped operators so the generic infix
  plugin knows to apply left's facts before evaluating right, without hardcoding those two symbols
- `commutative` / `assignable` — drive **registration-time** derivation in `OperatorRegistry`
  (mirror-image overload for commutative ops; auto-derived `<op>=` compound for `assignable` ops)
  rather than retry logic at call time (an earlier `findBinaryOperator` try/catch wrapper was
  removed in favor of this — it had a real bug where a mediocre forward match always won over a
  better swapped-order match, since the retry only fired on total failure)
- `narrowKeyOf` (turning an expression into a stable narrowing key) is being migrated to this same
  `extendWalker` plugin pattern (one plugin per expression kind — identifier, member access, …)
  instead of one hardcoded function, for the same reason.

## Type system — key pieces in `typecheck.ts`

- **`MatchScore`**: `Incompatible(-1) / Coercion(0) / Subtype(1) / Exact(2)`. `scoreArgAgainstParam`
  returns this (never `null` — an earlier `score === null` check was dead code and has been fixed
  to `score === MatchScore.Incompatible`).
- **`findOverload`**: arity filter → score each candidate → sort by `totalScore`, tie-break by
  `genericity` ascending (`fn.typeParams?.length ?? 0`) — fewer required type-param inferences
  wins a tie, same rule TS uses (a fully generic overload always scores `Exact` trivially, since
  a free type param is inferred to be exactly the argument then trivially equals it — without
  this tiebreak a generic overload can spuriously tie with, or beat, a more specific one).
- **`isAssignableTo`**: structural, standard co/contravariance for functions. Fixed bug:
  `_fnAssignable` used to bound its loop by `src.parameters.length`, silently ignoring extra `target`
  params when source's tail was a rest param — now loops to `max(src.length, tgt.length)`.
- **Generics**: `substituteTypeParams`/`subst` walk a `Type` replacing bound type params.
  `specializeClass`/`specializeFunction` instantiate a generic declaration with concrete type
  args. **Both are cycle-safe via a "tie the knot" cache**: register a mutable shell in a
  `Map<ClassType/FunctionType, Map<argsKey, Shell>>` *before* computing its fields, so a
  self-referencing generic (e.g. `TypedArray<T>.subarray(): TypedArray<T>`, or
  `ArrayClassType.constructors[0].returnType === ArrayClassType` literally, no typeRef wrapper)
  resolves instead of infinite-recursing. Cache entries are deleted on exception so a broken
  attempt doesn't poison future calls. `clearSpecializationCaches()` exists for long-lived
  processes (REPL/watch mode) where stale pre-fix results can otherwise mask whether a later fix
  actually works — **this bit us twice** in this conversation; if a fix "doesn't seem to work,"
  suspect a stale cache before suspecting the fix.
  - Bug fixed: `specializeClass`'s shell didn't clear `typeParams`, so a fully-substituted result
    still reported itself as generic to anything checking `typeParams.length`.
  - Bug fixed: `subst`'s `"class"` case used to substitute fields inline, unprotected — once
    `constructors` substitution was added (see below), this reopened the cycle risk for raw
    self-references. Fixed by routing a still-generic embedded class through `specializeClass`'s
    cache instead.
  - Bug fixed: `specializeClass` never substituted `.constructors` at all (only super/interfaces/
    instance/static type) — now included.
  - Bug fixed: `subst`'s `"typeRef"` case only consulted a `resolveTypeReference` hook, and only
    "worked" for embedded `.base` refs by accident (when the hook was unset, it fell back to
    treating the ref as resolved-to-itself, which happened to route into the right place). Fixed
    to prefer an embedded `.base` directly, falling back to the hook only when absent.
  - Bug fixed: `collectTypeParamBindings` (generic inference) only recognized `kind: 'typeParam'`
    self-references, but real declarations sometimes write a function's own type param as a bare,
    arg-less `typeRef` instead — both are now checked.
- **Conditional types**: `ConditionalType` (`checkType extends extendsType ? trueType : falseType`)
  and `InferType` (`infer R` binder). `conditionalOf`/`inferOf`/`mandatoryOf`/`returnTypeOf`/
  `parametersOf`/`nonDistributive` are factories. Distribution over a union happens exactly when
  TS does it: `checkType` is written as a *bare* type param and gets bound to a union — each
  member evaluated separately, results re-unioned via `unionOf` (drops `never`, dedupes).
  `inferMatch` does structural pattern-matching with capture for `infer`, including `infer`
  occupying a function's **rest param position** (binds a tuple of remaining params — needed for
  `Parameters<T>`). Known simplifications, not bugs: object/union/intersection patterns don't
  descend for `infer` (fall back to `typesEqual`); multiple occurrences of the same `infer` name
  always union (real TS varies union/intersect by position-variance).
- **Cast operators**: `findCastOperator`/`setLookupCastOperators` — a hook-based lookup for
  user-defined `operator<>(this: X): Y` conversions, wired into `isImplicitlyConvertible`.

## Operator registry (`operator-registry.ts`, shared between parser and type-inference)

Keyed by `(symbol, type)`. Real bugs found and fixed in the user's actual implementation:
- `import { match } from "assert"` — a stray import shadowed the intended local variable
  `matching` in a `!match` check; since the imported function is always truthy, this always
  took the wrong branch and **silently dropped every operator registered after the first
  distinct token in a given parsing mode** from `byMode`. Fixed to check `!matching`.
- Derived compound-assignment operators (`assignable: true` → auto-registers `<op>=`) used to
  inherit precedence/associativity/parsingModes from the *underlying* operator via spread, not
  from the actual assignment operator (`=`) — wrong, since `a += b + c` needs assignment's
  precedence, not `+`'s. Fixed by capturing the full assignment operator declaration (not just
  its symbol string) and pulling those fields from it.
- **Maximal munch**: `===`/`==`, `!==`/`!=` etc. can collide at a shared prefix. Fixed by sorting
  each mode's matched-token list by descending token length at *registration* time (not inside
  the hot-path `can_parse`), so the longer operator is always tried first regardless of
  registration order.
- Known collision risk flagged (not yet hit, but real): `assignable: true` on a comparison
  operator like `<` would collide with the genuinely distinct `<=` operator — compound-assignment
  derivation should stay opt-in per operator, never automatic for every infix symbol.

## Parser-side plugin gotcha (already fixed once, may recur)

`PostfixPlugin`'s old contract assumed **one plugin instance = one fixed precedence** (a static
`precedence`/`leftBindingPower` property, duck-typed via `'precedence' in plugin`). That broke
the moment `InfixPlugin` became a single shared class covering every infix symbol (each with its
own precedence via the registry) — the duck-type check silently excluded it from
`findPostfixPlugin`'s candidates entirely (infix operators stopped parsing at all). Fixed by:
adding an explicit `isPostfixPlugin: true` marker (replacing the duck-typing), and moving the
precedence-vs-`minPrecedence` comparison **into `can_parse` itself** (now takes `minPrecedence`
as a parameter) since only the plugin, after matching, knows which operator(s) it found and their
real precedence. **Other postfix plugins (call `()`, member `.`, index `[]`) were not migrated in
this conversation** — they still need the same marker + signature change if they still use the
old contract.

Separately (fixed earlier, foundational): a `PrefixPlugin`'s `parse()` must call
`parser.parseExpression(source, context, this.precedence)` for its operand — not
`parseExpression(source, context)` with an implicit `0` floor — or `!x || y` parses as
`!(x || y)` instead of `(!x) || y`, because nothing stops the operand parse from swallowing
lower-precedence binary operators.

## Type-position parsing (`|`, `&` for union/intersection types)

`Type<Kind>` cannot satisfy `LocatedASTNode` (`= Located & (ExpressionLite | Statement)`) — a bare
Type object has neither `.loc`, a `type` getter, nor `statementKind`. Type-mode parsing needs a
wrapper node (e.g. `TypeExpressionNode` carrying `resolvedType: Type<Kind>`, satisfying
`ExpressionLite` via a fixed `type` getter). `InfixPlugin.parse()` used to unconditionally build a
`BinaryExpression` — wrong in type mode. Fix in progress: an injectable result-builder (or the
user's `combine` hook on type-position operators) so the same Pratt-parsing mechanics serve both
modes, differing only in what kind of node gets constructed at the end. **This edit was attempted
but did not land in the file before the conversation moved on — still needs finishing**, along
with the `leftMode`/`rightMode` branch in `InfixPlugin.parse()` that decides whether an operand
should be parsed as a type or a value.

## Narrowing (control-flow type narrowing / type guards)

Went through **two major redesigns** before landing on the current architecture — worth knowing
so the wrong earlier version doesn't get resurrected:

1. ~~AST re-walk~~: a `narrowCondition(condition, host)` function pattern-matching the whole
   condition expression from *outside*. **Rejected** — this duplicates shape-detection the
   comparison/instanceof/call plugins already do while inferring themselves, and structurally
   can't work for short-circuit operators (`&&` infers each operand in isolation via separate
   `walker.inferType` calls before the whole condition is ever seen as one tree — narrowing has
   to happen *during* that walk, not after).
2. **Current design**: narrowing is generated locally, by whichever plugin/operator recognizes
   its own shape, and pushed as a **fact** onto the current scope; application is generic.

Current API surface (adjust names to whatever actually landed in the user's code):
```ts
interface NarrowingFact<Kind> { key: string; whenTrue: Type<Kind>; whenFalse: Type<Kind>; }

// on scope/context:
context.addUpcomingFact(fact: NarrowingFact<Kind>): void;
context.takeUpcomingFact(): NarrowingFact<Kind>[]; // read + clear
```

Pure, AST-agnostic primitives (`typecheck.ts`, solid, reuse freely):
- `excludeFromUnion(type, toExclude)` / `pickFromUnion(type, toPick)` — exact-member union
  filtering (drives `absenceFact`, i.e. `x === undefined`)
- `narrowToAssignable(type, target)` / `excludeExactMatch(type, target)` — used by `instanceOfFact`
  (true-branch: keep assignable members; false-branch: only prune an *exact* match, since pruning
  anything merely assignable-to-target would be unsound)
- `absenceFact(key, currentType, negated)`, `instanceOfFact(key, currentType, classType)`,
  `predicateFact(key, currentType, narrowedType)` (for `x is T` custom type guards — `whenFalse`
  is deliberately "no change", since a predicate only asserts what's true on `true`)
- `invertFacts(facts)` — swaps whenTrue/whenFalse on every fact, for `!`
- `applyFacts(context, node, facts, side)` — enters a scope for `node`, registers `fact[side]` as
  each key's narrowed type, shadowing the enclosing binding; caller walks `node` then calls
  `context.exitScope(node)`

Wiring, as currently landed in `TypeInferenceBinaryExpressionWalkerPlugin`:
- After inferring `left`: `const leftFacts = context.takeUpcomingFact();`
- Check `shortCircuit` on the candidate overloads (not hardcoded `'&&'`/`'||'` strings) to decide
  whether to `applyFacts(context, expression.right, leftFacts, polarity)` before inferring right,
  then `takeUpcomingFact()` again for `rightFacts` and `exitScope`.
- After `findOverload` resolves the actual operator: if it has `.narrow`, call it with
  `(leftType, rightType, narrowKeyOf(left), narrowKeyOf(right))`, push any resulting fact.
- **Everything gets re-pushed as this expression's own upcoming facts** (`leftFacts` +
  `rightFacts` + this operator's own new fact) — nothing is ever consumed-and-discarded; it
  bubbles up to whoever wraps the whole expression (an `if`, an outer `&&`).
- `TypeInferenceIfStatementWalkerPlugin`: after inferring the condition, `takeUpcomingFact()`
  once (all narrowing from the whole condition tree already bubbled up), `applyFacts(...,
  thenBranch, facts, 'whenTrue')`, and — for a bare `if` with no `else` whose then-branch always
  terminates (`blockAlwaysTerminates`: last statement is return/throw/continue/break, or a nested
  `if` where *both* branches terminate) — apply `whenFalse` to the *surrounding* scope, since
  that's the only path that reaches code after the guard clause.

### Known open gaps in narrowing (real, not yet resolved — decide before extending further)

- **`narrowKeyOf` and member chains (`x.y.z`)**: computing the key recursively is easy; the actual
  gap is that *nothing consults it*. Ordinary member-access type inference resolves `x.y.z`
  structurally (walk `x`'s type → `y`'s property → `z`'s property) and has no reason to check a
  scope-registered string `"x.y.z"` first. Two real options, not yet decided:
  (a) wire the member-access plugin to check `narrowKeyOf(expr)` against scope before resolving
  structurally, **plus** invalidate any registered key that an assignment target is-or-is-a-prefix-of
  (not just exact-match invalidation) — real work, and unsound without the invalidation half; or
  (b) restrict `narrowKeyOf` to bare identifiers only, so chains simply never narrow (safe by
  construction, less precise, which is what several real type checkers actually do).
- **Reassignment invalidation** generally: narrowing a variable in a branch, then reassigning it
  within that branch, should widen it back (or narrow to the new value's type). Not yet wired —
  depends on how the assignment path (now folded into the binary-expression plugin, since `=` is
  just another infix operator) interacts with scope. The binary-expression plugin fills in
  `.replace` to build an `AssignmentExpression` — invalidation would need to check for that result
  shape and clear/update any narrowed fact keyed by (or prefixed by) the assignment target.
- `narrowKeyOf` itself is mid-migration from a hardcoded function to the `extendWalker` plugin
  pattern (one plugin per expression kind) — decided on, not yet fully built out.

## Things to actively avoid re-doing

- Don't reintroduce `findBinaryOperator`'s try/catch commutative retry — registration-time
  mirroring in `OperatorRegistry` replaced it and fixed a real correctness bug the retry had.
- Don't centralize narrowing-shape detection back into one big dispatcher function — it was tried
  twice and rejected both times for the reasons above.
- Don't assume a "fix" that seems ineffective is wrong before checking for a stale
  `specializeClass`/`specializeFunction` cache if working in a long-lived process across edits.
- When editing large files via patches, verify signature lines weren't accidentally deleted by a
  `str_replace` whose `old_str` boundary was too short — this happened once in this conversation
  (a function signature got clipped) and was only caught by grepping for it afterward.

## Suggested first steps in a fresh conversation

1. Confirm current state of: `shortCircuit` field on `InfixOperator` (needed by the binary-expr
   plugin, may not be added to `_types.ts` yet), `NarrowingFact`'s actual current location/import
   path, and whether `TypeInferenceBinaryExpressionWalkerPlugin`'s filled-in version compiles.
2. Decide the member-chain narrowing question (option a vs b above) — it's blocking further
   narrowing work cleanly.
3. Migrate the remaining postfix parser plugins (call/member/index) to the new
   `isPostfixPlugin`/`minPrecedence`-in-`can_parse` contract.
4. Finish the type-position (`|`/`&`) `InfixPlugin.parse()` branch — the `combine`/`buildType`
   hook design is agreed, the actual code edit didn't land.