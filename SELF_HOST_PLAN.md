# Plan: compile the compiler with itself (to LLVM)

Branch: `self-host-llvm` (from `move-narrowing-to-types`). Written 2026-11-12, trimmed 2026-11-16.

**This file holds only what is pending.** Finished work, with the how and why, is in `SELF_HOST_DONE.md`
(the old progress log, verbatim). When an item here is fixed: delete it here, add a dated entry there.

## Scope
Full self-host = a JS-ish runtime in LLVM. Done as a ladder; each rung = one small compiled program + one test.

## Ladder status
- 0 baseline, 1 `number`, 2 core values, 3 arrays/Map/Set, 4 native classes, 5 closures, 6 objects/interfaces/destructuring,
  7 exceptions, 8 host IO shims (`node:path`, `node:fs`, `node:process`): DONE (see done log).
- 9 compile compiler modules: IN PROGRESS (below).
- 10 stage-2 bootstrap (compiled compiler compiles hello-world, then itself; compare IR of stage 2 vs stage 3): NOT STARTED.

## Per-rung rule
Add a failing probe in `src/test/selfhost/`, fix the compiler, keep all tests green, `pnpm build` with zero `error TS`.
Design rule: the core knows no runtime types; behavior = config + dialect (`.tsn`) classes (rule 13 of `AGENTS.md`).

## Risks
- Parser gaps on real compiler source.
- Dynamic typing in the compiler (`any`, `in`, WeakMap keyed by object) needs runtime tags.
- Node API surface; keep the shim list small.

## START HERE (handoff 2026-11-24, branch `self-host-llvm`, HEAD 64c1798, 455 tests pass, 0 `error TS`)
Direction (user decisions, replace older "write the whole runtime by hand" ideas):
- The compiler must still self-compile. No V8/Bun/QuickJS, no AssemblyScript replacement. REUSE existing classes/libraries instead of re-inventing them.
- Order: (1) clear probe walls by source edits / small compiler fixes; (2) a generic extern-library mechanism: PCRE2 behind `regexp.tsn`, libc / Ryu for number formatting;
  (3) generics audit (native generics PARTIAL, see item 10 below); (4) maybe reuse AssemblyScript collections.
- Only NON-native (plain) classes get prototype-style bases (decided; implemented for `extends call(...)` bases through imports).
- Do not delete root build artifacts (`out.ll`, `*.o`, `a.out`, `src_*.ll`): AGENTS.md rule 12.
**MILESTONE 2026-11-25 (HEAD 9bc9e6c, 470 tests): the probe passes. `node dist/cli.js src/parser/parser.ts -c compiler.config.json -o <dir>/p.ll` prints "Compilation successful!" and writes one .ll per module (run it from a scratch directory: it writes a `.ll` per module next to `-o`).**
Cleared on the way (all with tests in `src/test/selfhost/`): optional chain `a?.b.c`, hoisted functions without return annotation, forward calls to annotated arrow consts, number + string with a non-literal left operand,
`Array.isArray` narrows `unknown`, `o[key]` on boxed values, indexed access types `Ctx['k']`, `Object.create/getPrototypeOf/getOwnPropertyNames`, `Array.flatMap`, `Infinity`/`NaN`, numeric enums as numbers,
`ReadonlyMap/Set/Array`, `Partial<Options<T>>` lowering, dynamic calls on boxed receivers (`calleeSignature` in `call-emit.ts`), `TokenType` moved to `shared/token-type.ts`, leftover `debugger;` removed.
**MILESTONE 2 (2026-11-25): a native executable that imports `src/parser/parser.ts` builds, links and runs.** Driver (kept out of git, in `tmp-selfhost-drv/main.tsn` inside the repo so relative imports resolve):
`import { StringCursor } from '../src/parser/parser.js'; ... new StringCursor("  hello world").skipWhitespace()` prints `offset=2` (about 50 s to compile: ~90 modules, each its own `.ll`).
Found on the way: exported module-level names share ONE symbol namespace (`voidType` existed in `_types.ts` and `llvm-ir-ast.ts`: link error; renamed to `llvmVoidType`; expect more); `export const f = (..) => ..` is not callable from another module (rewritten as `export function f`);
`&&` / `||` now yield operand values (`x && f(x)`); `a ?? b` on a generic / `any` left operand has its own type; an opaque `%class.X` is declared for every class a module names but never defines.
**MILESTONE 3 (2026-11-25, HEAD after 584d014): the whole `Parser` class runs natively.** `new Parser(); parser.parseExpression(new StringCursor("1 + 2"), new ParseContext("x.tsn"))` prints `failed` / `diagnostics=1` (no plugin is registered, so the diagnostic is the expected one; the error path itself exercises
`PluginRegistry.walker`, string building and diagnostics natively).
**Rung 10 started (extensions natively).** Driver `new ExtensionLoader<any>(); loader.registerExtension(BaseExtension)` pulls the whole plugin graph into the build. Cleared so far: mapped types over `can_${P}` / `${P}` keep their literal prefix (`indexSignature.keyPrefix`, so `composer.walk` is the walk and not `can_walk`), `let x;` is `any`, enum-typed return signatures, `isObjectConstraint` etc.
Walls left (2026-11-25 end of session; each is a separate small gap; `process.cwd()` and a class used before its declaration (`new Later()`, stdlib-usage.ts:61: pending-declaration mechanism now covers classes, stale `declare` of the constructor replaced) are DONE; `resolve-import/root.ts:185` `fileURLToPath(import.meta.resolve(shim))` DONE: `src/shared/source-root.ts` (no `import.meta`) finds `src/compiler/plugins/ecmascript-base/` by searching upward from the program path `argv[0]`, then cwd; Node entry points (`cli.ts`, `extensions/llvm.ts`) pin it through `source-root-node.ts`. `extensions/typescript.ts` / `llvm.ts` `runtimeSource` still use `import.meta.url`. Re-run 2026-11-25 (54 s): remaining walls = root.ts:185, `_type-match.ts:264`, `variable-declaration.ts:29` (both reproduce only in the real module graph: isolated copies pass, see `boxed-index.test.ts`), `string-plugin.ts:57`, `delimited-plugin.ts:152` (call spread), `stdlib-usage.ts:159`, `serialize/index.ts:65`. First walls to look at next: `x.typeArgs![i]!` on a boxed value (`_type-match.ts:264`, `variable-declaration.ts:29`: indexed access on `class.Value`),
`parsed.output.loc?.start!` (string-plugin.ts:57), spread call `operator.parse!(context, previous, ...parts)` ("Too many arguments", delimited-plugin.ts:152), `super.firstTimeInitialize` on an imported base (ownership.ts:57), `serializer.serialize(..)` result typed boolean (serialize/index.ts:65).
Also found: in a class METHOD, `if (p !== undefined && p > 5) return ..;` with an optional `p` fails in emit ("void vs i32"; the same in a plain function works): worked around in `member-plugin.ts` with `(minPrecedence ?? 0) >= ..`.
NEXT (was): drive the whole `Parser` (needs extensions registered statically: `createLLVMExtension` etc. instead of the Node `DynamicExtensionLoader`), then parse `1 + 2` natively and compare the AST with the Node build's.
KNOWN GAPS found on the way and NOT fixed (worked around in the compiler's source): `new Set([x])` / `new Map([[k, v]])` (no iterable constructor argument; many sites outside the parser graph), `typeof x === 'function'` on an `any` value
(`typeof` is static: no run-time tags), `Object.entries(...).map` iterator helpers (`.values().map(...)` on Map/Set), `X ?? []` on arrays of a generic (reads `never`; cast workaround at `_type-match.ts` ~990/~1099).
NEXT: link what the probe emits and run it (rung 9 proper); then the same probe on `src/cli.ts`-free bundles of the other phases (inference, llvm), then the extern-library mechanism.
Probe: `node dist/cli.js src/parser/parser.ts -o /dev/null 2>&1 | grep -E "^[A-Za-z].* /Users/.*\([0-9]+\)$"` (after `pnpm build`).
Walls left in that probe (about 11 distinct; many may be cascades: a module with its own error exports nothing, so every importer fails with "Unable to infer return type"; fix ROOTS first):
1. DONE 2026-11-24 (HEAD c77aed6): `_type-match.ts:108` (a guard-clause narrowing leaked from one `switch` case into the next: every case body is now its own scope), `Partial/Required/Readonly<X>` in an interface `extends` (pass-through in `interface.ts` and `_declare.ts`),
   `operator-registry.ts:93` (the infix operator lookup cache was reused with another precedence: `p(b = a === 1 || c === 2)` grouped `a === (1 || c === 2)`; fixed in `infix-plugin.ts`, test in `precedence.test.ts`).
   `_type-match.ts:1009` DONE: `X ?? []` on an array of a generic (`classType.typeParams ?? []`, `TypeParam<Kind>[]`) reads as `never` (the `??` return type `Exclude<T1, null|undefined>` is left unevaluated); worked around by `(.. ?? []) as TypeParam<Kind>[]` in `specializeClass` and `specializeFunction`. ROOT NOT FIXED: other `?? []` sites (`_type-match.ts` ~1170, ~1428) may hit it.
   `a?.b.c` DONE (2026-11-25): `MemberPlugin.can_parse` ignored `minPrecedence`, so the right operand of `?.` swallowed `.c` (`a ?. (b.c)`); a call on an optional chain read as "source type is not defined". `JSON.stringify` DONE as a placeholder runtime (`json.tsn`, returns `"<json>"`, only for error messages). `compiler.ts` no longer uses iterator-helper `.values().map`.
   Walls in the probe now (after the above): `module-scheduler.ts:46` (static `[]` field, passes in isolation, so order dependent), `stdlib-handler.ts:245` ("indexing a primitive": `stdlib[functionName as keyof typeof stdlib]`), `_type-match.ts:1159`, `serialize/member.ts:15` ("success on primitive boolean": `composer.serialize` return type), `constant.ts:44` (`instanceof RegExp` unsupported: only plain classes), `type-alias.ts:48` ("No constructor signature for 'Closure'"), cascades `variable-declaration.ts:79`, `_monomorphize.ts:178`.
   The parser probe now takes ~8 minutes (run it in the background, wait on its pid, not on `pgrep -f`). Its current walls: `_type-match.ts:1157` `JSON.stringify` (library gap: no `JSON`), `serialize/index.ts:59`, `module-scheduler.ts:46` and the `schedulers`/`running` properties after it, `enum.ts:25`, `type-alias.ts:48`, `stdlib-handler.ts:245`.
   Tried and WORSE (reverted): `new Array<T>()` for the static `[]` field; a plain loop for the enum member map (gives `+` void vs i32); dropping the `keyof` cast at `stdlib-handler.ts:245`; annotating `PipelineRunResult<string[]>` in `serialize/member.ts` (moves the wall to `serialize/index.ts:59`).
2. `llvm/plugins/stdlib-handler.ts:245` `stdlib[functionName as keyof typeof stdlib]` (computed key on an object).
3. `serialize/member.ts:15` `composer.serialize(...)` result `.success` typed boolean.
4. `type-alias.ts:48` "No constructor signature found for 'Closure'"; `enum.ts:25` `.map` on an array literal with a typed callback.
5. `module-scheduler.ts:46:71` static `[]` field initialiser: fails only in the full compile (small repro works), maybe a cascade.
Older walls a-d (Proxy `lazyExports`, dynamic call by key, async `fs.readFile`, object-literal methods) are partly done: see "ECMAScript runtime" below.
Known compiler quirks: `switch` on a double fails in LLVM ("switch condition must have integer type", not fixed); no switch-based narrowing; template literals lower to `ECMAScriptString.concat`.
Not yet tested: real `extendWalker` plugin users natively; the base function's constructor body does not run on `new`.
Library gaps: `flatMap`, `JSON`, `Symbol`, `Object.keys` on class instances, `Buffer`, process APIs, `readdirSync/statSync/mkdirSync`, float parse.
Before each commit: `pnpm build` (zero `error TS`), `pnpm test`; end commit messages with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
Lesson: `rm -rf dist tsconfig.tsbuildinfo` before trusting a probe after hand-patching `dist` (a patched `dist` file that is not rebuilt gives phantom regressions; an unbraced `if` + instrumentation changes behavior). Failures of an imported function are usually cascades; instrument `dist` only with braces, and restore from git, not `/tmp/*.bak`.

## Pending: rung 9 probe walls (older notes; the START HERE list is current)
Probes: `parser/parser.ts` (also `compiler/llvm/codeGenContext.ts`, `pipeline/context.ts`, `pipeline/plugin-registry.ts`). Run from the repo root:
`node dist/cli.js src/parser/parser.ts -o /dev/null 2>&1 | grep -iv "^Loaded\|^Starting\|^Target\|^Extension\|starting phase\|^    at "` (writes `src_*.ll` into the cwd: ignored junk).
Open errors as of 2026-11-16 (third pass; import cycles are mostly solved: lazy exports now cover enums, annotated consts, class shells that are usable while being declared; a base class of another module is not
inferred in the wrong scope). What is left in the `parser/parser.ts` probe (serializer plugins DONE):
1. DONE (2026-11-17, module scheduler): `src/compiler/module-scheduler.ts` replaces the two-stage `importModule`. A module is parsed on its own (`advance(path, 'parse')`, a real program, never run);
   phases declare what the runtime imports must have reached (`PipelinePhaseConfig.imports`, e.g. `inferType: 'last'` in `extensions/llvm.ts`); the runner asks the scheduler before each phase;
   import cycles are skipped, not waited for; no phase name in the core (`compiler.ts` no longer splices `resolveImport`). `ImportResolverAnalyzer.importModule` is a facade for `advance(path, 'last')`.
   2026-11-17: exported interfaces now register in inference + lazy exports; a typeRef into a module still being inferred is read from its (lazy) exports, not rejected on `success`.
   (`_types.ts does not export ClassType` and `Cannot set type` are gone; 434 tests pass.)
   DONE 2026-11-17: `typeof x === 'string'` narrows `unknown`/`any` (and member paths) to the primitive; `a[0]` on a resolved `Array<T>` class reads its element type (no more `Cannot set type`). 434 tests pass.
   DONE 2026-11-17 (probe walls, each with a test in `src/test/selfhost/probe-walls.test.ts`): `Object.entries(rec as Record<..>)` typed tuples; computed object-literal keys (`{ [e]: v }`, inferred + emitted via `JSObject.set`);
   `o.m!(x)` (call of a non-null assertion); optional/aliased function values (`hook?.(x)`, `type Hook = (..) => ..`) in inference and emit; default parameters take the type of the default value;
   generic interfaces substitute their arguments (`PipelineRunResult<X>.output`); `Exclude<A | B, null | undefined>` evaluates (was deferred, so `x ?? y` on unions had a conditional type);
   a member read through several intersection/union parts prefers a declared property over an index signature; `if` branches always exit their narrowing scope (a throw inside used to hide the real error behind `Exiting scope that is not the current scope`).
   Source edits instead of features (valid TS, simpler for the compiler): `'##Mandatory': MandatoryType` literal key in `_types.ts`, `CompilationOptions` / `TypeInferenceContext` annotations in `operator-registry.ts`, `DescribeMatchHook` spelled out in `parser-plugin.ts`.
   Walls left in the `parser/parser.ts` probe (need a decision, see below):
   DECISION 2026-11-17 (walls a-c are not source edits, they wait for the ECMAScript runtime, see "ECMAScript runtime" below):
   a. `_declare.ts:274` `new Proxy(exports, { get })` (`lazyExports`): no `Proxy` in the dialect. Goes to the runtime `Proxy` (full implementation wanted).
   b. `pipeline/plugin-registry.ts:22` ``plugin[`can_${phase}`]?.(..)``: a call through a computed key (same as item 2 below); the plugin is a class instance, so it needs a by-name method lookup at run time. Goes to the runtime dynamic call.
   c. `shared/extension-loader.ts:110` `fs.readFile(..)` (async `node:fs/promises`): the compiler core is sync, the loader is not. Goes to the async core (below).
   d. `pipeline/context.ts:32` `this.addDiag(..)` ('Unable to determine the signature of method'), `operator-registry.ts:14` method `initializeOptions(..)` in a returned object literal ('did not produce a value': object-literal methods are not emitted).
   Known runtime gap seen: `if (typeof o.name === 'string')` on `o: { name?: unknown }` compiles in the type phase but emit declares `JSObject.get` twice (clang error).
   Also still open: `Unable to infer return type for call expression ~DescribeMatchHook` (`shared/parser-plugin.ts:141`, optional call on a cast `(plugin as {describeMatch?: Hook}).describeMatch?.(..)`).
2. `runner.ts:124` `result.output` where `result = phase.root[phaseName](..)`: a CALL WITH A COMPUTED KEY is parsed as a call of the key's name (`root[key](x)` emits `Value.key`); dynamic calls by key are not implemented.
3. `core-renderer.ts:35` `[...type.fields?.values() ?? []]` (spread of an optional iterator); `_type-match.ts:60` default parameter `seen = new WeakMap<..>()`; `operator-registry.ts:15` `options.operators!.registerAll(..)`;
   `import-cycle-tool.ts:60`; `destructuring.ts:37` `expandPattern` (recursive function without a return annotation).
Also open: `compiler/plugins/ecmascript/llvm.ts:80` ('new' property), `runtime-declare.ts:20`; `delete` as an expression value (statement form only); `Array.isArray`;
anonymous objects have no `constructor` (`({}).constructor.name` crashes).
9. Library gaps still open: `flatMap`, `JSON`, `Symbol`, `Object.keys` on class instances, `Buffer`, `process.cwd/env/platform/stdout.write` (add to `hostGlobals`), `readdirSync/statSync/mkdirSync`, float parse in `Number(x)`.
10. Native generics: PARTIAL. `type-inference/_monomorphize.ts` clones a same-module, non-exported `native class Box<T>` per explicit type-argument list (`Box<number>` -> `Box$number`, nested ok) before inference, so `T` members resolve. Not done: `new Box(5)` without explicit args, exported/imported templates (those stay erased), generic methods/functions, plain (non-native) generic classes.

## ECMAScript runtime (decided 2026-11-17)
1. Goal: a full ECMAScript runtime, `Proxy` included (replaces the "drop" notes for `Proxy`).
2. Dynamic calls (`obj[key](x)`, ``plugin[`can_${phase}`]?.(..)``, `f.call/apply`) are handled by that runtime (by-name method lookup), not by core emit special cases (rule 13 of `AGENTS.md`).
3. Async core: needed later for file parsing and performance (async `node:fs/promises`, parallel parse). Replaces the "async: drop, core is sync" stance; design it before the loader wall (c).
   STARTED 2026-11-17: `proxy.tsn` (`Proxy<V>` + `ProxyHandler<V>`, get/set/has over a string-keyed record) registered as an implicit import FROM `extensions/typescript.ts` (not llvm.ts). Probe: `src/test/selfhost/proxy.test.ts` (todo).
   DONE 2026-11-17: `unknown`/`any` record slots are tagged: writes through `t["a"] = v` / `t[k] = v` box (`holdsBoxes` in `binary-emit.ts`); reads follow the DECLARED index-signature type, not the narrowed one (`readsBoxedSlot` in `member-emit.ts`: `t["a"] = "x"` narrows the read to string but the slot holds a box); a constant key falls back to the index signature in LLVM member inference; a ternary typed `unknown` boxes concrete branches. Tests: `dynamic-keys`, `any-value`. 443 tests pass.
   `proxy.test.ts` (method form `p.get("x")`) passes with the non-generic `Proxy` (`target: { [key: string]: unknown }`, traps typed `unknown`).
   DONE 2026-11-17 (dispatch): property hooks. A plain class that defines `__get(key: string)` / `__set(key, value)` / `__has(key)` answers `o[k]`, `o.name` (for names the class does not declare), `o[k] = v`, `key in o`; the core knows no class name (`class.ts` sets the index signature from `__get`; `member-emit.ts`, `binary-emit.ts` call the hook). `proxy.tsn` uses them. `in` on plain objects now emits `JSObject.has` (runtime-key `in` gap closed); the `in` operator lost a stray `replace` hook that turned `k in o` into `k`. 445 tests pass (`proxy.test.ts`: get / set / has).
   DONE 2026-11-17: `delete o.x;` / `delete o[k];` (statement form): operator declared in `extensions/typescript.ts` (replaces the parse-only `DeleteOperatorPlugin`, now unused), emitted by `unary-emit.ts` without reading the operand; `__delete(key)` hook, else `JSObject.remove` on plain objects. `Proxy` has `deleteProperty`.
   DONE 2026-11-17: `Proxy<T extends Record<PropertyKey, unknown>>` (T = target). A type parameter of a plain class/function constrained to an object type is renamed `T$obj` (like `T$box`, see `_inheritance.ts`) and lowers to a `JSObject` pointer, not a tagged box, so index / `in` / `delete` work on it.
   DONE 2026-11-18: `ownKeys` trap (default: the target's own names): `Object.keys` / `Object.values` / `Object.entries` and `{ ...proxy }` go through a fifth hook `JSObject.onKeys` (C-string array) and `ownKeyList()`; `Object.values(unknown record)` and `xs[i] as T` on an `unknown[]` read tagged boxes; a spread of a hooked class keeps its index signature. 451 tests pass.
   Proxy NOT done (on purpose): `apply` / `construct` (function and class proxies need a callable exotic object = dynamic call of a closure by the runtime, item 2 below), `for..in` (not implemented for plain objects either), `getOwnPropertyDescriptor` / `defineProperty` / `getPrototypeOf` / `setPrototypeOf` / `isExtensible` / `preventExtensions` traps, `Proxy.revocable`, symbol keys, typed (non-`unknown`) records behind a proxy.
   DONE 2026-11-18 (self-host probe, 453 tests): `_declare.ts` compiles entirely (`importedDeclarationLoader?.(..)`: alias of a function type declared in another module, optional call of a function value = null-guarded; module-level `let` of an imported module works). DYNAMIC CALLS: `o[key](args)` / `o[key]?.(args)` (`emitDynamicCall` in `call-emit.ts`): the closure is read by a name computed at run time, arguments go in as slots by their static type, the result is boxed by the CLOSURE's own return kind (`flags >> 8`, set by `emitClosure`, boxed by `Value.fromDynamic`), a missing callee is `undefined`; the call has type `unknown`. Also: methods without annotation and without `return value` are `void` when hoisted (`addDiag`); `x.m!(..)` on an optional method of a plain object; `xs.map(m => ..)` on a receiver named `Array<P>` (the class parameter `T` binds to the reference's argument); type parameters constrained to an interface / plain class / `Record` are `$<Decl>$obj` JSObject pointers and their members follow the constraint (`context.pass` on `TContext extends PipelineContext<..>`).
   Walls left in the `parser/parser.ts` probe (2026-11-18): (1) `pipeline/plugin-registry.ts:88` `for (const plugin of plugins)` with `plugins: Iterable<..> | undefined`: for-of over an `Iterable` (arrays, Sets, Maps, generators share no runtime tag: DESIGN DECISION, see below); (2) `shared/extension-loader.ts:110` async `fs.readFile`; (3) `shared/operator-registry.ts:114` `op.narrow!(..)` on `Operator<Kind$box>` from another module (reproduces only there: the receiver type is an unresolved reference). `Math.max(...xs)` call spread: source edited in `plugin-registry.ts` (`reduce`); call spread is still a gap.
   Next: (1) `lazyExports` in `_declare.ts:274` (the real `new Proxy(exports, { get(target, key, receiver) {..} })` now passes the probe; the next wall of `_declare.ts` is `importedDeclarationLoader?.(..)` at line 342: a module-level `let hook: Alias | undefined` called with `?.`, 'Unable to determine the signature of function value'). Findings (449 tests pass):
   a. DONE 2026-11-17 (transparent proxies, 447 tests): `JSObject` has four optional hooks (`onGet` / `onSet` / `onHas` / `onDelete`, C-string keys, `Value` boxes) that `get` / `set` / `has` / `remove` consult first; names starting with `__` are internal and never trapped (`Proxy` keeps `__target` / `__handler`). `Proxy`'s constructor installs them with `JSObject.makeExotic(this, ..)`, so `new Proxy(t, h)` is an ordinary record: `w[k]`, `w[k] = v`, `k in w`, `delete w[k]` reach the traps whatever static type the reference has. LIMITS: values cross the hooks as tagged boxes, so only `unknown` / `any`-valued records are consistent (a typed record `{[k: string]: string}` reads a box as a raw slot); `Record<string, unknown>` spelled through the alias loses its type arguments before emit (`readsBoxedSlot` cannot see `unknown`): use `{ [key: string]: unknown }` meanwhile. Was: a Proxy must be TRANSPARENT: `wrap(e)` returns `T` and callers index it as a plain record (`w["a"]`), but `new Proxy(..)` returns a `Proxy` instance (a JSObject whose own keys are `target` / `handler`), so the read misses (null / segfault). Needs exotic dispatch at JSObject level: `JSObject.get/set/has/remove` consult an optional trap object stored on the target-side object (and `new Proxy(t, h)` returns a JSObject, not a `Proxy` instance). Design question: JSObject keys are C strings (`ptr`), hooks take `ECMAScriptString` (js-object.tsn cannot import string.ts without a cycle: check).
   b. DONE 2026-11-17/18: object-literal method shorthand is a function value (parsed as an anonymous declaration, like `m: (x) => ..`); `new C(.., { m(a, b) { .. } })` takes the unannotated parameters from the constructor's parameter type, bound by the other arguments (`instantiate.ts`: also reads a generic interface of the class's own module through its exports + `lookupTypeAliasParams`). Calls already did this for lambda arguments; object literal arguments of CALLS still do not.
   c. DONE: `Reflect` (get / set / has / deleteProperty, `reflect.tsn`, registered by the `typescript` extension); traps get `receiver`. Not done: symbol keys, `ownKeys`, `apply` / `construct`, `getPrototypeOf` / `defineProperty`. A module whose only closure mention is a struct field (`JSObject` hooks) now declares `class.Closure`.
   d. `depth = 0` then `depth > 4` in a function without annotation: 'Unable to determine result type for >' (a default parameter takes the literal type; annotated `depth: number = 0` in `_inheritance.ts` meanwhile).
   Also done on the way: `in` / `delete` unbox an `unknown` / `object` operand (`asPlainObject`), so `'kind' in value` works on narrowed unknowns (it silently returned the key before); generic FUNCTIONS get `T$obj` like classes.
4. Scope gate: the runtime is pulled in ONLY when the `typescript` extension (`compiler/typescript`) is used to compile a program. Programs built without it carry no runtime, no `Proxy`, no dynamic-call table. So: register the runtime from that extension bundle, never from the core.

## Pending: language / backend gaps
- `any`/`unknown`: JSObject slots untagged for properties read through an `unknown` receiver (`o.x`, `o[k]`, `in`, `Object.entries` on unknown data);
  generic `T` values untagged; `puts(v)` right after a narrowing to string needs a temp; reads of `Array<union>` elements untagged.
- Contextual type for object literals in `const x: T = {..}`, `return {..}`, assignments to union-typed fields, class field initializers (only call args now).
- Classes: `super.method()`, abstract methods, interfaces as runtime values, static accessors, getters on static members, interop typed `Foo` <-> struct.
- Plain objects: dynamic keys on class instances, `in` / `delete` with runtime keys, `o[k] += 1`, number keys, property order guarantees.
- Closures: `this` capture in arrow functions inside methods, mutated captured *parameters*, `arguments`, `const f = obj.method; f()` passes null `this`,
  calling a field typed by a generic function alias (`q.can(n)`), `async` (later: async core, see "ECMAScript runtime").
- Exceptions: `finally` on `return`/`break`/`continue` skipped, `break`/`continue` out of a try do not pop handlers, `catch (e)` always typed `Error`, `e.name`, stack traces.
- Destructuring: defaults (`{x = 1}`); call spread `f(...xs)`.
- Arrays: `indexOf/lastIndexOf` on strings compare slots by identity (only the `indexOf/includes` desugar is correct); `sort` default order (comparator is required);
  `join` is a `reduce` desugar; OPEN BUG: a lambda returning a bare string element in `reduce` with `""` initial returns garbage (element `String` vs accumulator `string`).
- Map/Set: iteration protocol beyond `for..of`, `forEach`, WeakMap; missing key reads as null slot.
- Wide natives (i128/u128) wider than a slot: box with a warning (not done).
- Strings: empty string is truthy (needs a length check); `substring()` length bug (`strLength 0`); `u32.toString()` has no receiver type;
  `x.toString()` on a number inside an IMPORTED module may link to a missing `NumberRuntime.toString`.
- Overloads: `u32` vs `number` operands give AmbiguousOverloadError (`i < arr.length`); cast for now, tie-break in `findOverload` later.
- Script-mode top-level variables are stack locals of `main` (not visible to functions).
- Array-typed public fields of imported classes (`r.caps[0]`) fail with "No typeRef base specified".
- RegExp: back-references, named groups, lookbehind, unicode classes, `(a*)*` empty-loop guard.
- Core cleanup still hardcoded: `lowerSemanticType` special-cases `String`; `string-usage.ts` injects `#Map`/`#Set`/`#RegExp` by scanning;
  `MapClassType`/`SetClassType`/`ArrayClassType` typing surfaces in `_types.ts` (move to `registerImplicitImport` + adoption).
- Imports: the implicit `ECMAScriptArray` import is skipped for in-memory snippets (no module graph); runtime files need `uint8array` imported before `string`.

## Gotchas
- After deleting anything in `dist`, also delete `tsconfig.tsbuildinfo` (`rm -rf dist tsconfig.tsbuildinfo`); `tsc` is incremental. Leftover `console.error`
  debug lines in `dist` break tests that grep output.
- Check value-import cycles with an SCC script over non-`import type` imports (`--import-tree` over-reports).

**Rung 10 status (2026-11-25, later).** Cleared: `fileURLToPath` / `import.meta.resolve` (now `src/shared/source-root.ts`), call spread in `delimited-plugin.ts` (explicit arities up to 4), `fs.accessSync` (now `existsSync`), `string-plugin.ts:57`, `stdlib-usage.ts:159`. Driver run = ~1-5 min. Walls left: (1) INDEXED ACCESS ON A BOXED `any` (`imports[0]` in `export-declaration.ts:104`, `argType.typeArgs![i]!` in `_type-match.ts:264`, `e[0][2]!` in `variable-declaration.ts:29`): `member-emit.ts` ~371 reports "Indexed access is not supported on class.Value". Needs a runtime `Value.indexAt(value, i)` (tag 8 array -> element box, tag 3 string -> charAt, object -> property by key); isolated repros with typed sources pass, the real graph types these as `any`. (2) `serialize/index.ts:65` `serializer.serialize(..)` typed boolean. (3) `super.firstTimeInitialize` on an imported base (`ownership.ts:57`).
