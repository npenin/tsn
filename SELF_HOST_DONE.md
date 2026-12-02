# Self-host: done log

Completed work moved out of `SELF_HOST_PLAN.md` on 2026-11-16, verbatim and in order. Only history lives here; open items live in the plan.

## Progress log
- 2026-11-12 rung 1a DONE: `number` -> `double` (typeToLLVM), shared int/float coercion
  (`src/compiler/llvm/numeric-coerce.ts`, used by binary + call emit), params use real names
  (fixed `ret i32 %%0`), function return types lowered through `lowerSemanticType`,
  `const-float` prints `1.0`. Runtime `string.ts`/`uint8array.ts` loop counters now `as u32`.
  Tests: 249/249 + `src/test/selfhost/number-double.test.ts`. hello-world still runs.
- 2026-11-13 rung 1b PARTIAL: runtime `NumberRuntime.toString(number)` in
  `ecmascript-base/number-string.ts` (integers only, fractions truncated) compiles, links and
  prints `1234` / `-70`. Compiler fixes needed on the way: mixed int/float binop opcode (`0 - x`
  -> `fsub`), ternary of numeric branches unified, `as <numeric>` now emits a real conversion for
  non-literals (kept as a binary `as` node; class casts still just retype), constructors of
  imported classes get a `declare`, bare `typeRef` return types from other modules resolve to the
  exported class. Tests: 251 incl. 2 new in `number-double.test.ts`.
- 2026-11-13 rung 1b DONE (integers): `(n).toString()` on a number is desugared in `call.ts` to
  `<marker>.toString(n)` (`ecmascript-base/number-runtime.ts`: marker + compile-time class type);
  `llvm-string-usage` swaps the marker for `#NumberRuntime` and injects the `number-string.tsn`
  import. `src/llvm-adapter/ssa.ts` now compiles end to end. Tests: 258/258, build clean.
- 2026-11-13 rung 1c DONE: ssa.ts IR bugs fixed. `x++`/`x--` return the old value (`postfix` flag on
  the desugared assignment); module-level `let`/`const` in non-script modules become `@globals`
  (`isModuleLevel`, `variablePointer`); `let x = 1` widens to `number` (`isConst` on the declaration);
  declared `string` lowers to `ECMAScriptString*`; decimal/exponent number literals parse; `as` no
  longer retypes non-literal operands; `NumberRuntime.toString` handles up to 6 fraction digits.
- NEXT rung 2: `boolean`/`string` ops used by the compiler (`slice`, `indexOf`, template literals),
  `null/undefined`, unions. Next probe: `src/parser/helpers/token.ts` / `src/parser/types.ts`.
  Known gap: script-mode top-level variables are still stack locals of `main` (not visible to functions).
- 2026-11-13 rung 2 started: parser fix. `x as A & B<C>` used to stop the type at `A` because `as` binds
  at 50 and type `&`/`|` at 30/20; the rest was then parsed as an expression-mode bitwise `&`.
  `InfixPlugin` now parses a `type`-mode right operand with binding power 0. Also fixed union/intersection
  merge (`right.members` was not spread). `parser.ts` now gets past this. Test: `selfhost/type-operand.test.ts`.
  NEXT parse blocker for `token.ts`: index signature in type literal `{ kind?: string;[key: string]: unknown }`
  (`_type-match.ts:67`, "Expected ']' after complex object key").
- 2026-11-13 rung 2 parse blockers cleared: index signatures in type literals (`[key: string]: V`,
  `json-plugin.ts`), `(type): type is X` (contextual keyword as predicate subject, `named-type-plugin.ts`),
  and a missing receiver type is now a diagnostic instead of a TypeError (`call.ts`).
  `token.ts` now parses with all imports; it stops in inferType at `Object.entries(...)` in
  `parser/expressions/binary-operator.ts`: JS globals (`Object`, `Map`, `Set`, `Array`, ...) have no types or
  runtime yet. That is rung 3 (and part of 8); next step is to give `Object.entries/keys` etc. a shim.
- 2026-11-13 rung 2 (cont.): `!x` now works for any operand with JS truthiness (`!` takes `unknown`, has an
  `emit`; shared `llvm/truthiness.ts`: double `fcmp one 0.0`, ints `icmp ne 0`, pointers `icmp ne null`, i1
  as is). Before, `!b` was silently dropped from the IR and `if (n)` branched on a `double`. `if`/`while`
  conditions go through the same lowering. TODO: empty string is still truthy (needs a length check);
  `&&`/`||`/ternary operands are not coerced yet.
  Inference: member access on literals (`"abc".length`, `/a/.test()`), string methods
  (slice/indexOf/startsWith/split/...), `RegExp` and an `Object.keys/values/entries` global are typed; none
  has a runtime yet. Default params with a class-typed param no longer fail (`undefined === p`).
  `token.ts` now stops at `super(...)` in a constructor (`parameter-expression.ts`): class inheritance = rung 4.
  Tests: `selfhost/truthiness.test.ts`, `selfhost/globals-members.test.ts`. 276 tests.
- 2026-11-13 rung 3 DONE (arrays, Map, Set; all verified by running native programs, `selfhost/arrays.test.ts`,
  `collections.test.ts`, `basics-runtime.test.ts`; helper `selfhost/run-program.ts` builds + runs in a temp dir).
  * Arrays stay native (`{i8* data, i32 length}`, `array-emit.ts`) but are now correct: element type/size from
    `T` (double = 8 bytes), numeric conversion on literals/push/index/assign, `a[i]`/`a[i] = v` with a double
    index, `length`/`push` typed `number`, new `pop()`, empty `[]` typed from its target (`this.x = []`).
  * `Map<K,V>` / `Set<T>`: NOT generic at runtime. `ecmascript-base/collections.tsn` stores pointer-sized slots,
    linear lookup, never frees; `kind` (hidden ctor arg, 1 = string keys) selects content equality. The compiler
    converts values to/from slots at each call (`collection-emit.ts`: double -> bitcast i64 -> inttoptr, etc.),
    injects the import when a program does `new Map/Set` (`string-usage.ts`), types are `MapClassType` /
    `SetClassType` in `_types.ts`. Missing key reads as the null slot (so `Map<string, number>` miss = 0).
    Swap in a hash table later behind the same interface. Not done: iteration protocol (`for..of m`), `forEach`,
    `entries()`, WeakMap.
  * Language/backend fixes found on the way (all pre-existing): same-module function calls never worked
    (top-level functions are now hoisted into scope); `return` did not convert to the return type
    (`ret i32 0` in a `u8` function broke hello-world); `new` used `alloca` (now `calloc`, args converted);
    field initializers were never run (desugared into the constructor); `!x` / truthiness (see above);
    string `===`/`!==` (-> `ECMAScriptString.equals`); `String` -> cstring implicit cast; `ptr === ptr`;
    `T | undefined` lowers as `T`; `new Map<K,V>()` keeps its type arguments (`CallExpression.typeArgs`);
    reserved words (`delete`) allowed as method names; `0 - 1` on number literals; null pointer literals.
  * The three gaps found at the end of rung 3 are fixed (tests in `basics-runtime.test.ts`):
    - ternary of string literals (`puts(c ? "a" : "b")`): branches of two literals of one primitive become a
      union of those literals (`ternary.ts`; `let` widens it back to the primitive), literal string types and unions of identical LLVM types lower to one type;
    - `T | undefined` parameters: the parser built `string | undefined` in a parameter as a bitwise-or
      `BinaryExpression` (the `parse` hook of type operators was only called for rest-delimited operators);
      `InfixPlugin` now calls the type operator's `parse`. Function types also lower their members via
      `lowerSemanticType`;
    - `i32` operators (`+ - * / %`, comparisons) in `ecmascript-base/i32.ts`.
  * Still open: generic user classes (`class Box<T>`) do not work (rung 4).
- 2026-11-13 rung 4 DONE (classes; `selfhost/classes.test.ts`, 8 programs built and run natively; 306 tests):
  * Inheritance: `extends` resolves the base (inferred first, `_inheritance.ts`); base fields become the prefix of the
    derived struct (so `D*` bitcasts to `B*`); inherited members copied into the derived `ClassType`
    (`ownMethods` tells who declares what); `super(args)` is inferred in `call.ts` (`superTarget`) and emitted as
    `Base.constructor(this as Base*, args)`; every class now has a constructor (empty one synthesized; derived
    forwards to `super`). Calls upcast pointers (`upcastPointer`) when a derived pointer meets a base parameter.
  * Virtual dispatch: a class in a hierarchy (extends something, or something extends it - scanned over all parsed
    modules) gets `virtualSlots` and a hidden first field `__vtable` (`i8**`). `new C` calls generated
    `C.__initvt(this)` (per-instance table, calloc'd, leaked) before the constructor; method calls load the slot and
    call through a bitcast pointer (`statements/vtable.ts`, `LLVMIRCall.func` may now be an SSA).
    Classes outside hierarchies keep direct calls. Not done: `super.method()`, abstract methods, interfaces.
  * Accessors: `get x()` / `set x(v)` are desugared into methods `__get_x` / `__set_x` (parser now keeps setter
    parameters); member read/write of `x` is turned into a call at emit time (virtual when needed, inherited).
    Static accessors are not handled.
  * Static properties: LLVM globals `Class.field` (constant initializers only; `external global` in other modules);
    read/write via `Class.field`. Static methods already worked.
  * Generics are ERASED, not monomorphized: `T` lowers to `i8*` (`erasedSlotType`, names recorded by
    `registerTypeParams`); values convert at generic boundaries (`erasure.ts`: ctor/method/function args to slot,
    results and field reads from slot, field stores). Generic functions infer `T` from argument types or explicit
    `f<number>(x)` (`specializeGenericCall`). `Box<number>` and `Box<string>` share one compiled class.
    Limits: `T extends Class` member access, generic methods returning/accepting `T[]`, constraints.
  * Found on the way: `new A().m()` parsed as `new (A().m())` (fixed in `new-plugin.ts`); the walker for
    `instantiate` unwrapped the node in `llvm-lower` (kept now); plain `function f()` statements were not hoisted
    (they are expression statements); class registry `lookupRegisteredClass` is the emit-time view of classes
    (inference scopes are gone by then; keyed by name only).
- NEXT rung 5: functions: closures/lambdas (env struct), rest/spread, default params, callbacks. Parse blocker for
  `token.ts` is still "left or right are not types" (`union-plugin.ts`) in one of its imports - find the file first.
- Gotcha: after deleting anything in `dist`, delete `tsconfig.tsbuildinfo` too (or `rm -rf dist tsconfig.tsbuildinfo`);
  `tsc` is incremental and can skip re-emitting. Leftover `console.error` debug lines in `dist` break tests that grep output.
- Gotcha: modules are emitted in import order; a module using `ECMAScriptString` must import
  `uint8array` before `string` (the auto-injected import comes too late for ordering).
- Known: u32 vs `number` operands give "AmbiguousOverloadError" (e.g. `i < arr.length`); fix by
  cast today, better by a tie-break rule in `findOverload` later.
- 2026-11-13 DESIGN SPLIT (decided with the user): `native class` = fixed struct layout, vtable dispatch, accessors
  as methods, static globals, erased generics (everything described under rung 4). Plain `class` = ECMAScript
  semantics (prototype chain, dynamic properties, tagged `Value`), to be built in step 2.
  Step 1 DONE: `native` modifier is core now (`class-declaration.ts`; `extensions/native-class.ts` is an empty shim);
  `'use native';` at the top of a file marks every class in it native (parser skips the directive, needed because
  runtime files must stay valid TS): string.ts, uint8array.ts, number.ts, collections.tsn, number-string.tsn use it.
  rung-4 tests moved to `selfhost/native-classes.test.ts` (use `native class`). 306 tests green.
  Until step 2 lands, plain classes still fall through to the same struct pipeline (the gate `class.ts`
  can_inferType / `class-declaration-emit.ts` can_emit currently accepts both); step 2 must split those gates.
- 2026-11-13 split step 2 DONE: plain `class` = ECMAScript object. Instance = `JSObject` (`ecmascript-base/js-object.tsn`,
  a native class: `proto` link + parallel key/slot arrays, linear lookup, C-string keys with pointer-equality fast
  path then `strcmp`). Per class `Foo` the module emits `Foo.__proto()` (lazy prototype: methods incl. `__get_x` /
  `__set_x`, `proto` = base prototype) and `Foo.__ctor()` (lazy constructor object: static properties, static
  initializers may be any expression). All in `llvm/plugins/statements/plain-class.ts`. `new Foo` =
  `JSObject.create(Foo.__proto())` + `Foo.constructor(this, ...)`; field read/write = `JSObject.get/set` with
  slot conversion (`erasure.ts`); method call = lookup by name on the chain, call through the pointer found
  (compiled signature, so generic `T` stays a slot); accessors = lookup of `__get_x`/`__set_x`; `super(...)` =
  direct `Base.constructor`; `x instanceof Foo` = `JSObject.instanceOf(x, Foo.__proto())`. `ClassType.native`
  tells the two apart (`false` = plain); `classStructName()` lowers plain classes to `class.JSObject*`.
  `string-usage.ts` injects the JSObject import into any module that declares/instantiates a plain class or
  imports a relative module. Generic classes work without erasure of the class itself; `T` values are slots.
  Fixed on the way: object identity `===` for class values, ternary with any-typed condition, struct dependencies
  (`class.Array`) copied on import, `internal` linkage for per-module key strings.
  Not done for plain classes: `super.method()`, dynamic keys (`o[k]`, `in`, `delete`), expando fields on
  unknown objects (`any`), `Object.keys`, tagged `Value` for `any`/`typeof` (values are still statically typed
  slots), property enumeration order guarantees, getters on static members, interop typed `Foo` <-> struct.
  Tests: `selfhost/plain-classes.test.ts` (10), `selfhost/native-classes.test.ts` (8), 317 total.
- 2026-11-13 rung 5 DONE (functions as values; `selfhost/closures.test.ts`, 13 programs; 332 tests):
  * Function values are CLOSURES: heap `{i8* fn, i8* env}` (`class.Closure`, `statements/closure.ts`); `lowerSemanticType`
    lowers every function type to a closure pointer. Lambdas / arrows / function expressions are anonymous
    `function-declaration` nodes (arrow expression bodies are turned into `return`); they are lifted to
    `lambda.N(env, params...)`, captured variables go into `env` as slots. Variables a lambda captures
    (`capturedByLambdas`) live on the HEAP (`heapVariables`, `isCell`) so closures share them and they outlive the
    frame; params / consts are captured by value. Named functions used as values get a `name.__thunk`.
    Calls through a function value: `emitClosureCall` (load fn+env, call with env first). Function types in type
    position are real `{kind:'function'}` types (`lambda-type.ts`), and the return type of an unannotated lambda is
    inferred from its returns.
  * Parameters: default values work for functions, methods, constructors and lambdas (`prependDefaultParameterInit`
    now also in `class-method.ts`); a missing argument is passed as `undefined` (NaN for numbers, -1 ints, null ptr,
    `padArguments`) and the callee's `undefined === p` test understands it; parameters the body assigns get a stack slot
    (`parameters.ts`). Rest parameters already worked.
  * Array callbacks `forEach/map/filter/some/every/findIndex/reduce`: inline loops (`array-methods-emit.ts`),
    typed in `ArrayClassType`; generic methods bind `U` from the callback (`bindTypeParams` follows function types);
    `map` returns `Array<U>` as a base-less typeRef resolved by name.
  * Contextual typing: unannotated lambda parameters take the callee's callback parameter types (inferred after
    the other arguments so `reduce`'s `U` is bound by the initial value); `x => ...` without parentheses parses.
  Not done: `find`/`indexOf`/`includes`/`join`/`sort`/`slice` etc. on arrays, mutated captured *parameters*,
  `this` in lambdas (arrow functions inside methods do not capture `this` yet), `arguments`, async.
- NEXT rung 6: object literals + interfaces (structural), destructuring, spread; then rung 7 (throw/try).
- 2026-11-13 rung 6 DONE (`selfhost/objects.test.ts`, 5 programs; 337 tests):
  * Object literals are plain objects = `JSObject` with no prototype (`object-literal-emit.ts`); object types lower to
    `class.JSObject*`; property reads/writes reuse the plain-class path (anonymous-object fallback in member-emit /
    binary-emit); `o.f(x)` with a function-valued property reads the closure and calls it (`emitObjectFunctionCall`).
    Literal property types widen (`{x: 1}` has `x: number`).
  * Interfaces: `type-inference/interface.ts` registers a structural object type under the name (with `extends`);
    `setNamedTypeResolver` lets `isAssignableTo` see through a bare name (`Point`) to what it declares; `getMember`
    accepts object types. Type aliases are NOT registered yet.
  * Destructuring is desugared at PARSE time (`parser/helpers/destructuring.ts`, hooked in the variable-declaration
    group): object (rename, nested), array (index, `...rest` = `slice`). Not done: defaults (`{x = 1}`), destructuring
    in parameters and `for..of` heads.
  * Spread: arrays `[...a, 1]` (inline append loop `emitAppendAll`; element types widen) and objects `{...o, y}`
    (`JSObject.assign`; the type merges the spread's properties). Call spread `f(...xs)` is not done.
  * `Array.slice` is emitted inline too.
- NEXT rung 7: `throw` / `try` / `catch` / `finally` (sjlj-less: result-return or setjmp), then rung 8 host IO.
- 2026-11-13 rung 7 DONE (`selfhost/exceptions.test.ts`, 6 programs; 343 tests):
  * `throw` / `try` / `catch` / `finally` with setjmp/longjmp. Runtime `ecmascript-base/exceptions.tsn` (native):
    a linked stack of handlers, `ExceptionRuntime.push/pop/raise/current`. `try` (`statements/try-emit.ts`) allocates a
    512-byte jmp_buf, pushes it and calls `setjmp` INLINE (declared `returns_twice`, new `LLVMIRFunction.attributes`),
    then branches to the body or the catch path; the normal exit pops the handler, `raise` pops it before `longjmp`.
    `return` inside a try pops the handlers it leaves (`context.tryStack`). try/finally without catch re-raises after
    the cleanup (pending flag). The `throw` operator got an `emit` hook (`emitThrow`). Uncaught: prints and exit(1).
  * `Error` is a built-in plain class (`ErrorClassType` in BuiltInTypes, implementation `ecmascript-base/error.tsn`,
    injected with the exception runtime by `string-usage.ts` when a module uses try/throw/Error); `class X extends Error`
    works; the catch variable is typed `Error`.
  * Also: string literal data globals are `internal` now (two modules both had `ecmascript_string_data.3`);
    a function whose body falls off the end returns the right typed zero (`zeroValue`).
  Not done: `finally` on `return`/`break`/`continue` (the handler is popped but the finally block is skipped),
  `break`/`continue` out of a try do not pop handlers, `throw` of non-objects (numbers/strings are fine as slots but
  `catch (e)` types them as Error), stack traces, `e.name`, `async`.
- NEXT rung 8: host IO (`node:fs`, `node:path`, `process.argv`) via a small libc shim module, then rung 9 (compile leaf
  modules of the compiler itself, starting with `src/llvm-adapter/ssa.ts`, `parser/types.ts`, `helpers/token.ts`).
- 2026-11-13 rung 9 STARTED (`src/parser/types.ts`, `helpers/token.ts` as probes). Done so far:
  * ZERO value-import cycles in `src/` (checked with a small SCC script over non-`import type` imports; the old
    `--import-tree` over-reports because it counts type imports). Leaves added: `llvm/plugins/slots.ts`,
    `statements/closure-types.ts`, `parser/helpers/punctuation.ts`.
  * Module-level initializers: non-constant `const x = new X()` / `{..}` run in a per-module init function registered in
    `@llvm.global_ctors` (priority = emission order, imported modules first); a file that defines `main` is a module,
    not a script (`context.moduleMode`). Functions/classes may use module variables declared later
    (`_pending.ts`: inferred on demand in the program scope, in both inferType and llvmInferType; globals pre-registered
    at emit). `ensureFunctionDeclared` compiles the defining module on demand (`classModulePath`, `runtimeModules`).
  * Parser gaps fixed on real sources: `typeof x` / `typeof x[number]` in types, `keyof`, indexed access types
    (`T['k']` approximated by `any`), `A.B` qualified type names (enum members lower to string/number), `x as const`,
    `readonly T[]`, `(A & B)[]` function return types, type-only words (`infer`, `keyof`) usable as identifiers,
    bad type operands are diagnostics not crashes. `typeof x` in code answers from the static type.
  * BLOCKER (architectural, next): `import type` of a class (e.g. token.ts -> `StringCursor` from parser.ts) is not
    resolved, because modules are inferred one after another in value-import order and type-only edges are ignored,
    so `source.freeze()` has no type. Needs a DECLARATION PASS before bodies: for every module reachable (type-only
    imports included) register classes / interfaces / enums / aliases / function signatures from annotations only
    (`class.ts` pass 1 already builds the member signatures; split it into `declareClass` called at resolveImport time
    and reused by the full inference), then infer bodies. Until then compiler modules with type-only cross references
    cannot be compiled.
  * Smaller known gaps hit: `in` narrowing / member access on `unknown`/`object` values (needs `any` = tagged value),
    abstract base classes in other modules need the declaration pass too, `Object.keys/entries` runtime, `JSON`,
    `node:fs` / `node:path` / `process` shims (rung 8), `WeakMap`, `Symbol`, regex literals runtime, string methods
    (`split/slice/indexOf` runtimes), template literals.
- 2026-11-13 rung 9 (cont.): type-only imports are parsed and declared (lazy `_declare.ts`, also seeds exports at
  resolveImport) but never compiled; `x?.y`, `s[i]`, short-circuit `&&`/`||` on any operands, `null` = `undefined`,
  constructor parameter properties, missing generic args = `any`, unannotated method return guesses in declarations.
  `helpers/token.ts` now gets as far as EMIT: it stops at `source.exec(follow)` because RegExp has no runtime.
  Next walls, in order: (1) RegExp runtime (a backtracking matcher in `.tsn`, `exec/test/lastIndex`, `string.match/
  replace/split(regex)`); (2) heterogeneous unions (`number | false`, `A | B`) have no lowering (no tagged values) -
  either tag them or restrict the dialect (token.ts was already edited to `string | undefined`); (3) `node:fs`,
  `node:path`, `process` shims; (4) `Object.keys/entries`, `JSON`, `WeakMap`, template literals; (5) `any`/`unknown`
  values (dynamic property access on slots).
- 2026-11-13 wall (1) RegExp DONE (`selfhost/regexp.test.ts`, 3 tests / 22 patterns; 350 tests green):
  * `ecmascript-base/regexp.tsn` (native class `RegExp`): backtracking VM over the BYTES of the subject. Supports literals,
    `.`, classes, `\d\w\s\b\B\n\t\xHH\uHHHH`, `^ $`, groups, `(?: )`, lookahead `(?= ) (?! )`, alternation, `* + ? {n,m}`
    (greedy and lazy), flags `g y i m`. `exec` returns `string[]` or undefined; `matchIndex` = JS `result.index`;
    `lastIndex` honoured with `g`/`y`. Not done: back-references, named groups, lookbehind, unicode classes, the
    `(a*)*` empty-loop guard, `string.match/replace/split(regex)`.
  * Wiring (like Map): builtin `RegExpClassType` is only the typing surface (`native`, ctor, `test/exec/lastIndex/...`);
    `string-usage.ts` injects `#RegExp` when a module does `new RegExp`/uses a literal; `vtable.ts runtimeModules`
    finds it. A regex literal is now parsed as `new RegExp(pattern, flags)` (`regex-plugin.ts`, original on `regexLiteral`).
  * Bugs found on the way: (a) indexing with a replaced node (`a[(i + 1) as u32]`) crashed `member.ts`;
    (b) two sequential `for (let i ...)` loops in one scope emitted backwards SSA numbers (second `let i` reused the
    first one's slot: `declared` flag in `variable-declaration-emit.ts`); (c) string methods (`slice`, `substring`,
    `charAt`, ...) were called with `double` args because the typed signature says `number` while the runtime takes
    `u32` (call-emit now declares `ECMAScriptString.*` from the compiled module): `s.slice(1, 4)` returned "" before.
  * Known gaps seen: `x.toString()` on a `number` inside an IMPORTED module links to a missing `NumberRuntime.toString`
    (injection only in the main module); `u32.toString()` has no receiver type; `substring()` computes a wrong length
    (`new ECMAScriptString(buffer.slice(..))` with strLength 0); array-typed public fields of imported classes
    (`r.caps[0]`) fail with "No typeRef base specified".
  * `token.ts` now stops at `source.exec(follow)`: `StringCursor.exec` returns the TS lib `RegExpExecArray | null`,
    which has no lowering. Next: lower `RegExpExecArray` to `string[]` (+ `index`), then walls (2) heterogeneous unions,
    (3) node:fs/path/process shims, (4) Object.keys/JSON/WeakMap/template literals, (5) any/unknown.
- 2026-11-13 walls round 2 (353 tests green; new tests `do-while`, `enums`, `optional-params`):
  * `token.ts` and `parser/types.ts` now compile to IR that `llc` accepts. Wall list broken on the way:
    `RegExpExecArray` = `string[]` builtin; `StringCursor.exec` annotated; `do { } while` had NO emit plugin
    (`do-while-emit.ts`); `for..of` as an unbraced `if` body emitted twice (scope block spliced twice); empty `[]` with
    `void` element type; a call before a same-module `function` left a `declare` next to the `define`; Map/Set runtime is
    injected into any non-runtime module with relative imports (`#Map`, `#Set`); `ECMAScriptString.*` and `Uint8Array.*`
    resolve through `runtimeModules`; `s[i]` returned the index when `charAt` could not be declared (now an error).
  * Language fixes: `Enum.Member` folds to a constant at emit (also imported enums; numeric members auto-increment);
    `key in obj` with a runtime key no longer throws; `a == b` on `string | undefined` operands compares content
    (`ECMAScriptString.equals`); `undefined` boolean is false (`undefinedFor(i1)`), which fixed `opts?.flag` on a missing
    object; type literal members `{ a?: T }` now keep their NAMES and TYPES (`json-plugin.ts` used `toString()` on a node and
    read `internalType` off a bare `Type`); type aliases are registered (`type-inference/type-alias.ts`); members of
    intersections / type parameters / `any` (`findMemberQuietly`, unresolved = `any`); intersection types lower to the object
    representation; `'a' | 'b' | undefined` lowers like its present members; `super()` of a base without code is a no-op;
    method calls on `any` infer `any`; `for (x of undefinedType)` is a diagnostic. Compiler source edit: removed the unused
    enum reverse-mapping line in `binary-operator.ts`.
  * Probe state: `token.ts`, `parser/types.ts` OK. `pipeline/context.ts` stops at `Map.entries()` + tuple destructuring in a
    `for..of` head (`for (const [name, token] of map?.entries() ?? [])`) and a dynamic key write `result[`is${name}`] = true`.
    `parser/parser.ts` stops at `this.value?.toString()` on a `T`/`any` value (needs tagged `any`, wall 5).
    `pipeline/plugin-registry.ts` fails in inferType with "Exiting scope that is not the current scope" (scope pushed in
    `llvm-adapter/llvm-ir-ast.ts` 58:64, a type-level construct) and `operator-registry.ts` hits a circular JSON error.
  * Next walls, in order: (a) tuples `[K, V]` + `Map.entries()/forEach` + destructuring in `for..of` heads; (b) dynamic
    keys `o[k]` / `o[k] = v` on plain objects (`JSObject.get/set` by runtime key); (c) the scope-mismatch crash;
    (d) tagged `any` for `toString()`/`typeof`; (e) mixed unions; (f) node:fs / path / process shims; (g) JSON, WeakMap.
- 2026-11-13 walls round 3 (355 tests green; new tests `narrow-scope`, `template-literal`):
  * Wall (c) scope-mismatch crash FIXED: `binary.ts` called `exitScope(expression.right)` after `expression.right` had been
    replaced by its inferred node, so enter/exit used different nodes. It now keeps the original node (`scopeNode`).
    Test: `selfhost/narrow-scope.test.ts` (fails without the fix; only asserts the crash message is gone, the same snippet
    still hits the later `unknown` emit wall `Operands of '!==' have incompatible types (opaque vs i32)`).
  * Template literals with numbers: `+` is now declared for a left `string` AND a left `String` class (`string.operators.ts`),
    and `binary.ts` wraps a `number` right operand of a string `+` in `NumberRuntime.toString(n)` (same marker as `n.toString()`).
    Test: `selfhost/template-literal.test.ts` (`` `${prefix}_${counter++}` ``, runs natively).
  * Probe state: `pipeline/plugin-registry.ts` now stops at `llvm-adapter/llvm-ir-ast.ts` 476:51 with "could not determine type
    of parameters on object" (`member.ts` `getMember`, member access on an object type). NEXT: look there first.
  * Still open from round 2: (a) tuples + `Map.entries()` + `for..of` destructuring, (b) dynamic keys `o[k]`, (d) tagged `any`,
    (e) mixed unions, (f) node:fs/path/process shims, (g) JSON, WeakMap; plus `unknown` in emit (`opaque` vs `i32`).
- 2026-11-13 walls round 4 (356 tests green; new test `selfhost/discriminated-union.test.ts`):
  * Wall `llvm-ir-ast.ts 476` ("could not determine type of parameters on object") FIXED. It was discriminated-union narrowing:
    `switch (t.kind) { case 'function': t.parameters }`. Pieces: (a) `discriminantFact` / `discriminantNarrow` in `_narrowing.ts`
    (`a.k === 'lit'` narrows the union `a`; the operators' `narrow` hook now gets `lookup` + `resolve`, so it stays local to
    the operator); wired into `===`/`!==` of `_narrowing.ts`, string equality and the identity operators; (b) `NarrowKeyMemberPlugin`
    was never registered, so `a.b` had no narrow key; (c) new `type-inference/switch-statement.ts` (narrows each case body,
    skips empty fall-through cases); (d) `{ kind: 'x' as const }` keeps the literal (`asConst` flag, `new.ts`);
    (e) `findOverload`: a bare `T` param no longer scores `Exact`, so `string === string` beats the generic identity `===`
    (before, `s.kind === 'a'` on a literal union silently compared POINTERS).
  * `switch` on a string subject: inference rewrites each case pattern to `subject === pattern` (`conditionCases`), emit
    tests them in order with `condbr` (`switch-emit.ts`); before it emitted an LLVM `switch` on a pointer.
  * Probe: `pipeline/plugin-registry.ts` now stops at `llvm-ir-ast.ts 558` with "cannot access entries on Map" = wall (a)
    (`Map.entries()` + tuples + `for..of` destructuring). Next: (a), (b) dynamic keys, (d) tagged `any`, (e) mixed unions,
    (f) node:fs/path/process, (g) JSON/WeakMap.
- 2026-11-13 wall (a) tuples DONE (358 tests green; `selfhost/tuples.test.ts`):
  * A tuple `[K, V]` lowers to `class.Array*` of pointer-sized SLOTS (`lowerSemanticType`). `t[0]` is typed from the tuple
    element (`member.ts`) and emit loads the slot then `fromSlot` to the element type (`member-emit.ts`). A tuple-typed
    array literal stores `toSlot` values after numeric coercion (`array-emit.ts`), so `["x", 5]` keeps `5` as a double.
  * `Map.entries()` (typed `Array<[K, V]>`, runtime `collections.tsn` returns 2-slot arrays).
  * `for (const [k, v] of xs) body` is desugared at PARSE time to `for (const $fN of xs) { const [k, v] = $fN; ...body }`
    (`for-statement.ts`; the body block is flattened because a nested block's scope block is not spliced by for-of emit).
  * Probe `pipeline/plugin-registry.ts` now stops at: "Destructured parameters are not yet supported" (lambda params
    like `([name, type]) => ...`), `Cannot set type` at `parser/helpers/_uncategorized.ts:32`, `node:path` exports, and
    `cannot access join on Array` (`import-cycle-tool.ts:23`: array `join` missing). Also `Object.assign` type (`presets.ts`).
  * NEXT: (b) dynamic keys `o[k]`; destructured parameters; array `join/find/indexOf/includes/sort`.
- 2026-11-13 destructured parameters DONE (359 tests green): `([k, v]) => ...` and `function f([a, b]: T)` get a temporary
  name and the body starts with the destructuring (`prependParameterDestructuring`, shared by functions, methods, lambdas).
  Also: Map `keys/values/entries` return a base-less `Array<T>` typeRef (the based one lost its type args, so
  `m.keys().forEach` never compiled); `for..of` over such a typeRef; mixed-type array literals with a `number` member store
  doubles; return-type dedupe in `function-declaration.ts` used `JSON.stringify` on class types (circular crash) and now uses
  `typesEqual`; switch case scope exit is in `finally` (it masked the real error with "Exiting scope that is not the current").
  Probe `pipeline/plugin-registry.ts` now reports (no crash): "Unable to infer type for constant expression" (location
  unknown, find it), `Cannot set type` at `_uncategorized.ts:32` (`/^[0-9a-fA-F]{2}$/.test(raw.substring(..))`),
  `node:path` exports, array `join` (`import-cycle-tool.ts:23`), `Object.assign` (`presets.ts:9`).
  NEXT: array `join/find/indexOf/includes/sort`, `Object.assign` typing, then (b) dynamic keys `o[k]`.
- 2026-11-14 array `indexOf` / `includes` DONE (360 tests green; `selfhost/array-lookup.test.ts`): desugared in `call.ts`
  inference to `findIndex(v => v === x)` / `some(v => v === x)` when the receiver is an array (so strings compare by content).
  NEXT: array `find`, `join` (string[]), `sort`; `Object.assign` typing; then (b) dynamic keys `o[k]`.
- 2026-11-14 array `find` DONE (361 tests green; `selfhost/array-find.test.ts`): inline loop like `findIndex` in
  `array-methods-emit.ts`, result slot holds the element, starts as `undefinedFor(elementType)`; typed `T | undefined`.
  NEXT: `join` (string[]), `sort`; `Object.assign` typing; then (b) dynamic keys `o[k]`.
- 2026-11-14 array `join` DONE (362 tests green; `selfhost/array-join.test.ts`): desugared in `call.ts` to
  `xs.reduce((a, v, i) => (i === 0 ? "" : a + sep) + v, "")` (default sep `,`). Found on the way: a ternary whose
  branch types were neither assignable nor convertible left the ternary UNTYPED (`else debugger;`), now a union.
  OPEN BUG: a lambda returning a bare string element (`(a, v, i) => i === 0 ? v : a`, or `return v`) in `reduce` with a
  literal `""` initial returns garbage at runtime (element `String` class vs accumulator primitive `string`: no
  conversion on return). Worked around in `join`; fix the return/ternary conversion later.
  NEXT: `sort`; `Object.assign` typing; then (b) dynamic keys `o[k]`.
- 2026-11-14 array `sort(compare)` DONE (`selfhost/array-sort.test.ts`): inline stable insertion sort in
  `array-methods-emit.ts` (`emitSort`), in place, returns the array. Comparator is REQUIRED (no default order yet;
  JS default is by string, add later by desugaring to a comparator). Also `join` on `number[]` works.
  NEXT: `Object.assign` typing; then (b) dynamic keys `o[k]`.
- 2026-11-14 `Object.assign(target, source, ...)` DONE (`selfhost/object-assign.test.ts`): typed `<T, U>(T, U, ...any[]) => T & U`
  (`ObjectGlobalType.assign`), emitted in `call-emit.ts` (`emitObjectAssign`) as `JSObject.assign` per source, value = target.
  Limit: with 3+ sources the type only merges the first two; the runtime copies them all. Works on plain objects only
  (not class instances typed as native structs).
  NEXT: (b) dynamic keys `o[k]` / `o[k] = v` on plain objects; then `Object.keys/values/entries` runtime, JSON, WeakMap,
  tagged `any`, mixed unions, node:fs/path/process shims.
- 2026-11-14 wall (b) dynamic keys DONE (365 tests; `selfhost/dynamic-keys.test.ts`): `o[k]` / `o[k] = v` on plain objects with a
  runtime string key. Inference: `o[expr]` on an object type = index signature value (else `any`); `o["name"]` falls back to the
  index signature when the name is not declared. Emit: `readPropertyByKey` / `writePropertyByKey` / `emitDynamicKey`
  (`plain-class.ts`; ECMAScriptString key -> C string) used by `member-emit.ts` and `binary-emit.ts` (`dynamicKeyTarget`).
  Not done: dynamic keys on class instances, `in` / `delete` with runtime keys, `Object.keys/values/entries` runtime,
  compound assignment `o[k] += 1`, keys that are numbers on objects.
  NEXT: `Object.keys/values/entries` runtime (needs `JSObject` enumeration), then the probe `pipeline/context.ts`
  (`result[`is${name}`] = true` now should pass), JSON, WeakMap, tagged `any`, mixed unions, node:fs/path/process shims.
- 2026-11-14 `Object.keys/values/entries` DONE (366 tests; `selfhost/object-enumeration.test.ts`): runtime
  `ecmascript-base/object-runtime.tsn` (`ObjectRuntime.keys/values/entries` over the JSObject table, keys become
  ECMAScriptString, entries are 2-slot arrays), compiled on demand (`runtimeModules`), emitted by `call-emit.ts`
  (`emitObjectEnumeration`). Inference: `values`/`entries` take the common property type (or the index signature value) when
  there is one, else `unknown`. Own properties only, insertion order. Not done: class instances (native structs), number keys.
  NEXT: probe `pipeline/context.ts`, `plugin-registry.ts`, `parser/parser.ts` again and fix the next wall; then JSON, WeakMap,
  tagged `any`, mixed unions, node:fs/path/process shims.
- 2026-11-14 probe round (366 tests green): `findOverload` tie-break added (`_type-match.ts`): after score and genericity, fewer
  class-typed parameters wins, so `any + "."` picks `string + any` over `String + any` (was AmbiguousOverloadError at
  `member-expression.ts:32`). Probe walls now:
  * `pipeline/context.ts`: (1) `for (const [name, token] of options?.customModifiers?.entries() ?? [])`
    (`class-member-utils.ts:105`): "unable to determine the type of the iterated expression" = `a?.entries() ?? []` (optional
    call + `??` with an empty array has no type); (2) `codeGenContext.ts:26` `this.executedPhases.llvmInferType`:
    member access on a mapped/record object type by a name not declared (needs index-signature or `any` fallback).
  * `parser/parser.ts`: `toString()` on a `T`/`any` value -> "Unable to determine function type for call to toString" (tagged `any`).
  * `pipeline/plugin-registry.ts`: "Unable to infer type for constant expression" (location unknown) and "cannot infer the type of
    the receiver".
  NEXT: fix (1) `??` typing with `[]`, (2) executedPhases member typing, then locate the plugin-registry constant.
- 2026-11-14 walls 1 (`??` iterable) DONE (367 tests; `selfhost/annotated-generics.test.ts`). Three real bugs behind it:
  * `for (x of a ?? b)`: `for-statement.ts` inference ignored the node returned by the operator's `replace`, so the iterable
    had no type; it is stored back now.
  * annotated generics lost their arguments: `TypeGenericPlugin` (`parser/plugins/type/generic-plugin.ts`) put them in a
    wrapped `typeParams`, never `typeArgs`, so `m: Map<string, number>` / `opts?: Map<K, V>` had unresolved `K`/`V` (only
    `new Map<..>()` worked). It sets `typeArgs` now.
  * `a?.m()` was a plain call: the call plugin dropped the `?.` flag and `call-emit.ts` had no guard. Now `emitOptionalCall`
    (guard on the receiver, `undefined` result slot, `precomputed` receiver) like the member version.
  Probe walls now: `context.ts` -> `class-member-utils.ts:109:59` "source type is not defined" (right after the fixed line) and
  `codeGenContext.ts:26` (member on `executedPhases`); `parser.ts` -> TypeError reading 'type' of undefined (find the stack);
  `plugin-registry.ts` unchanged. Still missing: `Map.forEach`, `Set` iteration.
- 2026-11-14 walls round 5 (368 tests; `selfhost/cast-member.test.ts`): `context.ts` probe went from 3 walls to the next ones.
  * Mapped types `{ [k in K]?: V }` parse (json-plugin) as an index signature over `string` (approximation).
  * Same bug class as `??`: operators with a `replace` (`(x as T)`) return a NEW node and member / call inference threw it away, so
    `(x as T).m`, `(x as T)[k]`, `(x as T)?.m()` had "source type is not defined". `member.ts` and `call.ts` store it back.
  * `o[k]` on a named alias/interface type resolves the alias first; an unresolvable index (`typeParam`, `typeRef`, unions) is `any`
    instead of "Cannot set type"; `for..of` over elements of unresolved typeRef no longer crashes.
  * `findOverload`: when several declarations of the same operator tie (`!` on `any`: boolean.ts and i1.ts) the one with an `emit`
    hook wins instead of AmbiguousOverloadError.
  Probe now: `context.ts` -> `codeGenContext.ts:42` "could not determine type of name on object" (`typeDecl.name`, an object/union
  member); `plugin-registry.ts` still "Unable to infer type for constant expression"; and after `context.ts`:
  `llvm-adapter/serializer/types.ts:37` "cannot access can_llvm-serialize on LLVMRenderPlugin" (member of a type-only imported class
  from a computed key). `parser.ts` unchanged (TypeError `reading 'type'`, get the stack).
- 2026-11-14 constant wall DONE (368 tests green): "Unable to infer type for constant expression" was a class-valued constant
  (`ECMAScriptString` as call source of the string `+`/`===` desugar) walked by inferType. `call.ts` now skips walking a
  function-valued source (like `NumberRuntimeMarker`); `constant.ts` also types `null`/`undefined`/bigint and prints the value.
  Probe `codeGenContext.ts` now stops at: `String(x)` global call (`parser/helpers/_uncategorized.ts:35`, receiver `String`
  unknown), `node:path` exports (rung 8 shim), and one "cannot infer the type of the receiver" with no location (add `loc`).
  NEXT: `String(...)` / `Number(...)` / `Boolean(...)` globals, then rung 8 shims (`node:path`, `node:fs`, `process`).
- 2026-11-14 `String.fromCharCode/fromCodePoint(n)` + `parseInt(s, radix)` DONE (369 tests; `selfhost/string-globals.test.ts`):
  typed NATIVELY in inferType (`StringGlobalType`, `parseIntType` in `_types.ts`: `string` / `number` results), boxed to the
  `NumberRuntime` statics only later, in `llvm-string-usage` (`string-usage.ts`, like the `toString` marker; `parseInt` gets the
  default radix 10 there). Runtime in `number-string.tsn`, UTF-8 encoding for code points up to 4 bytes.
  PARSER BUG FIXED (found on the way, was misattributed to unrelated lines): `fastForwardToClosingPair` (`parser.ts`) matched the
  regex delimiter pair `/ ... /` as ONE event across lines, so `(a / b) ...` swallowed the closing `)` up to the next `/`; failure
  depended on how many `/` came later in the file. A `/` right after an operand (`\w $ ) ]`) is a division now.
  Still missing: `String(x)`, `Number(x)`, `Boolean(x)` conversion calls; `Uint8Array.get/set` are not on the typing surface
  (use `a[i]`). NEXT: those, then rung 8 shims (`node:path`, `node:fs`, `process`).
  Also fixed: `llvm-string-usage` never walked the right operand of `||` / `&&` (commutative overloads), so a string `===` there
  kept the raw `ECMAScriptString` class constant ("Unable to infer type for constant expression"); the error now names the
  constant. `parser/helpers/_uncategorized.ts` now compiles to IR. NEXT: `String(x)` / `Number(x)` / `Boolean(x)`, rung 8 shims.
- 2026-11-14 `String(x)` DONE (371 tests; `selfhost/string-globals.test.ts`): `call.ts` rewrites `String(x)` to `x.toString()`
  (identity when `x` is already a string); `String` global got a call signature and call inference reads object `callSignatures`.
  `NumberRuntime.toString` now returns `string` (was `ECMAScriptString`: `n.toString() + "!"` had no overload).
  Still missing: `Number(x)`, `Boolean(x)`. NEXT: those, then rung 8 shims (`node:path`, `node:fs`, `process`).
- 2026-11-14 `Number(x)` / `Boolean(x)` DONE (372 tests; `selfhost/string-globals.test.ts`): `call.ts` rewrites `Boolean(x)` to `!!x`,
  `Number(x)` is identity on numbers and `parseInt(x)` on strings (integers only, no float parse yet). `unary.ts` stores back the
  operand node returned by inference (same bug class as `??` / `as`). NEXT: rung 8 shims (`node:path`, `node:fs`, `process`).
- 2026-11-14 rung 8 `node:path` DONE (374 tests; `selfhost/node-path.test.ts`): `node:path` resolves to a shim written in the language
  (`ecmascript-base/node-path.tsn`: join/normalize/dirname/basename/extname/resolve/relative/isAbsolute; posix, no cwd). Needed:
  * `shimModules` in `resolveImportPath` (`root.ts`) maps a host module name to a source file.
  * `import ns from m` / `import * as ns from m` expand to aliased named imports `ns.name` (`type-inference.ts`, parser marks
    default specifiers `default: true`); `ns.f(...)` / `ns.x` are rewritten to those names (`namespaceMember` in `member.ts`, `call.ts`).
  * aliased function imports (`import { f as g }`) call the real symbol (`resolveName`); imported functions are direct calls, with rest args.
  * imported (non-entry) modules that only mention `string` in a signature now pull in the string runtime (`string-usage.ts`).
  KNOWN BUGS found: `String.lastIndexOf` returns a wrong index (shim uses a forward scan); reading an imported `const` (`path.sep`) fails
  in emit ("ECMAScriptString-to-cstring ... unexpected LLVM value type"); `lambda` in the shim (`filter(x => ...)`) emitted `opaque*`.
  NEXT: `node:fs` (readFileSync/writeFileSync/existsSync via libc fopen/fread), `process.argv`, then rung 9.
- 2026-11-14 the 3 bugs found with `node:path` are FIXED (378 tests):
  * string `indexOf`/`lastIndexOf`: callers declared the call as `double` while the runtime returns an `i32` (garbage results); the
    callee's numeric return type now wins (`call-emit.ts`), `-1` is read signed, and `lastIndexOf` no longer underflows its `u32` loop.
  * imported `const`/`let` (`path.sep`): plain-typed exports keep their type in the importer; reads load the exporting module's global.
  * lambdas: `lambda.N` clashed between modules (now `internal`, and the serializer renders `linkage`); `Array<T>` results of
    `filter`/`map` indexed to `any` (-> `opaque*`), now the element type; method calls on string literals (`"a/b".split("/")`) now lower.
  NEXT: `node:fs` (readFileSync/writeFileSync/existsSync via libc), `process.argv`, then rung 9.
- 2026-11-14 rung 8 `node:fs` DONE (379 tests; `selfhost/node-fs.test.ts`): `node:fs` / `fs` resolve to a shim written in the language
  (`ecmascript-base/node-fs.tsn`: `existsSync`, `readFileSync(path, enc?)`, `writeFileSync`; libc fopen/fread/fputc, chunked read, throws
  `Error` on a missing file). The old `node:fs` / `fs` stubs in `stdlib-handler.ts` are gone. `string-usage.ts` now treats runtime-dir files
  named `node-*.tsn` as user code (so they get the Error/exception injection). Limits: UTF-8 only, no `readdirSync`/`statSync`/`mkdirSync`,
  `encoding` ignored. In a shim use `bytes[i]` (Uint8Array `get/set` are not on the typing surface) and `(s as ECMAScriptString).buffer`.
  NEXT: `process.argv` / `process.exit` / `process.cwd`, then rung 9 (compile compiler modules).
- 2026-11-14 rung 8 `node:process` DONE (380 tests; `selfhost/node-process.test.ts`): `import { process } from 'node:process'` gives
  `process.argv` (string[]) and `process.exit(code)`. A bare `main()` is rewritten to `main(i32 argc, i8** argv)` after codegen
  (`llvm/process-entry.ts`): it stores both in module globals and defines `__process_argc()` / `__process_argv_at(i)` (declared under
  `std:libc`). The shim reads them lazily in a getter (global ctors run BEFORE main, so a module-level `argv` const would be empty).
  Also fixed: `%class.Array` is declared on first array field access (`array-emit.ts`); an imported global pointing to a struct pulls
  that struct in (`import-declaration-emit.ts`, `%class.JSObject` for `process`); host-shim detection is one helper (`isHostShim`).
  Not done: global `process` without import (needs an auto-import when the identifier is used), `process.cwd/env/platform`, `process.stdout.write`.
  NEXT: rung 9: auto-import for the `process` global, then probe `pipeline/context.ts`, `plugin-registry.ts`, `parser/parser.ts` again.
- 2026-11-14 global `process` DONE (381 tests): a program that mentions `process` without declaring it gets `import { process } from
  'node:process'` prepended in the resolveImport phase (`resolve-import/global-imports.ts`, table `hostGlobals`; add `Buffer`, ... there).
  Inference fixes: a ternary branch without a type is a located diagnostic (was a TypeError in `resolveGeneric`); `unknown`/`any`
  absorb in generic binding (`x === "a"` with `x: unknown` infers now).
  PROBES NOW: `context.ts`, `parser.ts`, `plugin-registry.ts` all reach EMIT of `resolve-import/global-imports.ts` (compiler source
  compiling itself) and stop at `Operands of '===' have incompatible types (opaque vs ptr)`: `unknown` lowers to `opaque`.
  Census: ~1500 uses of `unknown` / `any` in 99 of 367 source files. THE next wall is wall (d): a runtime representation for
  `any` / `unknown`. Decision needed (see below) before more probing; every probe hits it.
  Options: (1) tagged `Value` box `{tag, slot}` at every `any` boundary + tagged JSObject slots (full dynamic semantics: typeof, ===,
  toString, `o.x` on unknown); (2) box only at `any` boundaries, keep JSObject slots untagged (cheaper, `o.x` on unknown gives a
  Value only when the static type of the slot is known - wrong for truly dynamic data); (3) restrict the dialect: rewrite compiler
  sources to avoid `unknown` (1500 edits, rejected so far).
- 2026-11-15 wall (d) `any`/`unknown` DONE as tagged boxes (387 tests; `selfhost/any-value.test.ts`, `concat-in-literals.test.ts`):
  * Runtime `ecmascript-base/value.tsn` (native class `Value {tag, num, ref}`; tags 1 bool, 2 number, 3 string, 4 object, 5 function; null
    pointer = `undefined`): `fromBoolean/fromNumber/fromPointer`, `strictEquals`, `truthy`, `typeOf`, `toString`, `toNumber`, `toPointer`.
    Compiled ON DEMAND (`runtimeModules.Value`), not injected.
  * `any`/`unknown` lower to `%class.Value*` (`inferred-type.ts`). `value-emit.ts`: `boxValue` / `unboxValue` / `callValueFunction`; boxing is
    OFF while compiling value.tsn itself (`boxingEnabled`). Boundaries: `coerceNumeric` (now a wrapper over `numeric-convert.ts`),
    `convertArgument`, call-emit `upcastPointer`, `return`, `as`, string->cstring, identifier reads narrowed by `typeof`, `===`/`!==`
    (-> `Value.strictEquals`), truthiness (`Value.truthy`), `typeof x` (-> `Value.typeOf`), `x.toString()` (-> `Value.toString`, plain object ->
    "[object Object]"). `undefined` literal is tagged (`undefinedLiteral`) so it boxes to the null Value, not number -1.
  * Plumbing fixed on the way: `p[i]` on a raw `ptr` is typed as the pointee (was a fallback `any`, which now means Value!); on-demand runtime
    compile restores the SSA counter and gets the full phase list (`allPhases`); `runtime-declare.ts` leaf breaks a value-import cycle
    (check cycles with a SCC script over `dist/`); discriminant narrowing flattens `A | undefined` with `A` a union alias; union callee
    return types; the synthesized string `concat` call is not re-inferred (array literal elements are inferred twice).
  * NOT done: JSObject slots are still UNTAGGED (a property read through an `unknown` receiver, `o.x` / `o[k]` on `unknown`, `in`, `Object.entries`
    on unknown data); `puts(x)` right after `typeof x === 'string'` narrowing (implicit cstring cast bypasses the unbox; use a temp);
    generic `T` values stay untagged slots (`x.toString()` on `T` cannot dispatch); `string + any` overload now boxes the right operand.
  * Probe state: `pipeline/context.ts` stops at `Array.splice` (codeGenContext.ts:101); `parser/parser.ts` at `toString()` on a `T` value;
    `plugin-registry.ts` finishes inference slowly (~2 min) and stops at an unlocated receiver error.
  * Array methods the compiler sources use and the backend lacks: `splice` (7), `unshift` (27 incl. non-array), `shift` (1), `reverse` (2),
    `concat` (6), `flatMap` (8), `lastIndexOf` (2).
- 2026-11-15 DESIGN DECISION (user): no more backend emitters per runtime type. The core must be unaware of Array/Map/string layouts;
  behavior is configuration + dialect code. Arrays become an `ECMAScriptArray` class written in the dialect (ECMAScript semantics, erased
  `T` in pointer-sized slots like `collections.tsn`); raw `ptr` arrays get helper functions written in the dialect. Proven: a generic
  dialect class over `ptr[]` with `unshift/shift` compiles and runs today. Plan: (1) `ecmascript-array.tsn` with the missing methods;
  (2) an extension config entry maps the array type to that class (typing from its declaration, calls as ordinary method calls);
  (3) migrate `array-emit.ts`, `array-methods-emit.ts` (push/pop/slice/callbacks) and `collection-emit.ts` (Map/Set) to the same
  mechanism and delete the hardcoded emitters. Open point: element size (uniform 8-byte slot is simplest).
  * DONE 2026-11-15: `ecmascript-array.tsn` (`ECMAScriptArray<T>`, over a native `ptr[]` of slots); every array element is now stored as ONE
    SLOT (`slotSize` = 8 in `slots.ts`, `loadElement` / `storeElement` in `array-emit.ts`), whatever its type; typed storage is `Uint8Array`.
    Wider than a slot (i128/u128): to be boxed with a warning diagnostic (not done). A generic class named inside itself (`Box<T>` in
    `Box`) now binds to the use's type args (`resolveGeneric`).
  * DONE 2026-11-15 (wiring): `src/compiler/runtime-classes.ts` is the registry (class -> runtime module, the array class name, implicit
    imports); `src/extensions/llvm.ts` fills it. The array object IS `ECMAScriptArray` (layout `{data, length}`, struct name from config);
    every program gets an implicit `import { ECMAScriptArray }` (`global-imports.ts`, `always`), and its methods that the built-in
    `ArrayClassType` does not describe (`splice`, `shift`, `unshift`, `reverse`, `concat`, `indexOf`, `lastIndexOf`, `at`, `set`) are ADOPTED
    from the declaration (`_runtime-array.ts`) so `list.splice(...)` is an ordinary call on the dialect class.
  * Known gaps: `indexOf/lastIndexOf` compare slots by identity (a string element needs content equality: needs an element-type-aware
    equality); the implicit import is skipped for in-memory snippets (no module graph); `lowerSemanticType` still special-cases `String`
    -> `ECMAScriptString` and `process`/Map/Set emitters are still hardcoded.
  * NEXT: move `push/pop/slice/forEach/map/filter/some/every/find/findIndex/reduce/sort/join` into the class and delete the emitters in
    `array-methods-emit.ts` / the array branches in `call-emit.ts`; same for `collection-emit.ts` (Map/Set); literals/index/for-of then
    only need the layout. Then flatMap, Value-boxing warning for wide natives, and rerun the rung 9 probes (`context.ts` should pass `splice`).
- 2026-11-15 probe: callback methods (`each(fn: (v: T, i: number) => void)`, `mapTo<U>`) in `ecmascript-array.tsn`.
  Fixed on the way: function types with `T` params lower to a closure (`lowerSemanticType` checked `canConvertToLLVM` first, so a method
  param `fn: (v: T) => void` had no LLVM type); `%class.Closure` is declared on a call through a closure too (`fieldPointer`).
  `each` works for string elements. WALL: closure ABI vs erased generics. A lambda compiled with concrete types (`(v, i) => i * 2`
  takes/returns `double`) is called by the dialect class with SLOTS (`i8*`); pointers work by luck, numbers break (`nums[1]` also
  loses `U`). Decision needed: (a) wrap a lambda passed to an erased-generic function-typed parameter in an adapter thunk that converts
  slots <-> concrete types (`erasure.ts`, at the call site), or (b) keep callback methods (forEach/map/filter/reduce...) inlined in
  `array-methods-emit.ts`. Recommend (a): it also fixes `Map.forEach` and any user generic taking callbacks.
- 2026-11-15 closure slot ABI DONE (thunks; 390 tests; `selfhost/closure-slot-abi.test.ts`): EVERY closure is now called with slots.
  `emitClosure` points the closure at `name.__abi(env, i8* ...) -> i8*` (`emitSlotEntry`), a thunk that converts slots to the lifted
  function's concrete parameters, calls it, and converts the result back; `callClosure` converts args to slots and the result from the
  slot. No call-site detection or declared-type lookup needed, so dialect classes (`ECMAScriptArray`, `Map`) can call any lambda.
  Probe verified: `each` / `mapTo<U>` as methods of `ecmascript-array.tsn` work for strings and numbers (probe methods removed again).
  NEXT: move `forEach/map/filter/some/every/find/findIndex/reduce/sort/join/push/pop/slice` into `ecmascript-array.tsn`, delete the
  emitters in `array-methods-emit.ts`, then the same for `collection-emit.ts` (Map/Set).
- 2026-11-15 generic results keep `U` (391 tests): the loss was in `subst` (`_type-match.ts`), not in the typeRef. Member lookup specializes the
  class for `T` while a method's own `U` is still free, which makes a specialized class shell with a free `U` inside; the `class` case of
  `subst` returned any shell with empty `typeParams` unchanged, so the later binding of `U` never reached it. Now a shell records
  `appliedTypeArgs` + `genericOrigin` (`ClassType`), and `subst` re-specializes it when those args change. `arrayElementOf` (`_types.ts`)
  reads the element type from a `typeRef` or a specialized class. The earlier `unbindArrays` workaround is gone.
- 2026-11-15 array callback methods moved to the dialect (392 tests): `forEach/map/filter/some/every/findIndex/reduce/sort` are methods of
  `ecmascript-array.tsn`; `emitArrayMethod`, `emitSort` and `arrayCallbackMethods` are DELETED (`array-methods-emit.ts` keeps only `emitArraySlice`).
  * `find` is desugared in `call.ts` inference to `((a: T[]) => { const i = a.findIndex(f); return i < 0 ? undefined : a[i]; })(xs)`: a slot cannot
    carry `undefined` (a stored `0` and a miss have the same bits), the call site can (NaN for numbers, null for pointers). Needed for it: a lambda
    called where it is written works now (inference uses the callee node's own type, `llvmInferType` walks its body, `emitClosureCall` emits the
    callee), and `coerceNumeric` turns the `undefined` literal into NaN for a double target (a ternary used `-1.0`).
  * Call sites of generic methods known only from typing now read the slot return from `funcType` (`reduce` gave 3 instead of 16).
  NEXT: `push`/`pop`/`slice` into the class (`push` is variadic; `emitArrayPush` is also used by literals and spread), `join` (still a reduce desugar),
  then `collection-emit.ts` (Map/Set), then flatMap and rerun the rung 9 probes (`context.ts` should pass `splice`).
- 2026-11-15 `push` / `pop` / `slice` moved to the dialect (395 tests; `selfhost/array-class-methods.test.ts`): `array-methods-emit.ts` is DELETED and
  `emitArrayPop` too; `call-emit.ts` has no array special cases left. The class cannot be built from `push` of a raw slot array, so `push` grows
  with `realloc` and writes slots by index, `pop` / `shift` / `splice` set `this.length`. `emitArrayPush` stays in `array-emit.ts` as a LAYOUT
  primitive (literals, spread, `for..of` desugars). Rest arguments of numbers are converted with `concreteForSlot` at the call site.
  Bug fixed on the way: missing trailing arguments were padded from `funcType.parameters.slice(argValues.length)`, which is off by one when the
  receiver is in `argValues` but the callee type (from typing) does not list `this`: `xs.slice(1)` read a garbage `end`.
  `join` stays a desugar (to `reduce`): the class cannot stringify an erased `T`. Still open: `flatMap`, `lastIndexOf`/`indexOf` of strings compare
  slots by identity (the desugar covers `indexOf`/`includes` only).
  NEXT: `collection-emit.ts` (Map/Set) as dialect classes behind the config, then rerun the rung 9 probes.
- 2026-11-15 Map / Set moved to the dialect (395 tests): `collection-emit.ts` is DELETED; `m.get(k)` / `s.add(v)` are ordinary method calls on the generic
  dialect classes `Map<K, V>` / `Set<T>` (`collections.tsn`; the generic boundary converts slots, as for arrays). Making the classes generic matters:
  the built-in typing names `K` / `V` were never registered as type parameters, so they lowered to `JSObject*`. The hidden `kind` constructor
  argument (1 = string keys) is no longer computed in `instantiate-emit.ts`: `registerHiddenConstructorArguments` (`runtime-classes.ts`) lets the
  extension (`extensions/llvm.ts`) say which classes take extra constants and how to compute them from the type arguments.
  Still hardcoded: `string-usage.ts` injects `#Map` / `#Set` (scans `new Map`), `_types.ts` keeps `MapClassType` / `SetClassType` as the typing
  surface (like `ArrayClassType`). Both can move to `registerImplicitImport` + adoption later.
  RUNG 9 PROBE `pipeline/context.ts` now passes `splice` and stops at: `this.labelCounter` (a field typed by a later assignment: "could not
  determine type"), `this.can_llvm-serialize` (member of a type-only imported class through a computed key, `serializer/types.ts:37`),
  `toString()` on a `T` value (`parser/parser.ts`, wall d for generics: `T` values are untagged slots).
  NEXT: those three walls, then `flatMap`, then rerun `plugin-registry.ts` and `parser/parser.ts`.
- 2026-11-15 three probe walls of `pipeline/context.ts` fixed (399 tests; `selfhost/field-initializer-type.test.ts`, `selfhost/type-gaps.test.ts`):
  * a class field without annotation (`private labelCounter = 0;`) took no type (member access: "could not determine type"): it is the initializer's
    type now, widened like a `let` (`class.ts`);
  * declaration merging (`interface X extends Y {}` + `class X`): the interface's members are merged into the class; an interface extending a base
    this compiler cannot expand (the `PhaseSupport<..>` mapped type over template-literal keys, approximated by an empty object) gets a `string -> any`
    index signature (`interface.ts`), which the class inherits, so `this['can_llvm-serialize']` resolves to `any`;
  * `x as A & B` inside an array literal lost its cast: `NewExpression` inferred its elements TWICE (a first loop for all `new`, then again in the
    `[` branch) and the first pass had already replaced the `as` node by its retyped operand. The `[` branch reuses the first pass now.
    Also: an intersection source in LLVM-phase member inference looks the member up in each part.
- 2026-11-15 probe `pipeline/context.ts` (400 tests; more cases in `selfhost/type-gaps.test.ts`): INFERENCE now passes for the whole module; emit is next.
  Fixed on the way: `for..of` over a Map / Set iterates `entries()` / `values()`; type aliases whose union members are bare names of the defining
  module are bound at registration and in the declaration pass (`type-alias.ts`, `_declare.ts`; `llvm-ir-ast.ts` now names its `typeof xType`
  members as real aliases, a `typeof variable` cannot be declared lazily); aliases are kept for emit (`registerTypeAliasType`), so a cast to
  `type A = Foo<number>` finds the class; `%class.Closure` is declared in any module whose signatures mention it; a base class imported from
  another module is resolved by the lazy declaration (`ImportedDeclaration`, built in `parser.ts` from the module's recorded imports).
  WALL (emit, `codeGenContext.ts:26`): `(x as LLVMTypeInferenceContext)?.getType(exp)`. `TypeInferenceContext` is an INTERFACE (it extends
  `ISemanticContext`, which declares `getType`). Two gaps: (a) the declaration pass ignores `extends` of interfaces (and of interfaces imported
  from other modules), so `getType` is unknown and the call falls to the generic path (`JSObject.getType`); (b) once (a) is fixed, calling a method
  through an INTERFACE-typed receiver that really is a plain-class instance crashes: prototypes store raw method pointers (called with `this`), while
  `emitObjectFunctionCall` expects closures (object literals store closures). Repro: `selfhost` style program with `interface Reader { getType(n:
  number): number }`, `class Ctx { getType(n) {..} }`, `function read2(h: Reader) { return h.getType(4) }` -> segfault.
- 2026-11-15 method closures (option A) + interface declarations (401 tests; `selfhost/type-gaps.test.ts`):
  * A `Closure` is `{ fn, env, flags }` (24 bytes). Class prototypes now store METHOD closures (`flags` = 1, `Foo.m.__mabi(this-as-env, slots..)`,
    `emitMethodClosure`); a call through a property (`callMethod` / `callClosure(.., receiver)`) selects the receiver or the closure's own env with a
    `select`, so ONE call site serves object-literal functions and class methods (interface-typed receivers no longer crash). `lookupMethod` /
    `callPointer` are gone; accessors and plain method calls use `callMethod`. Caveat: `const f = obj.method; f()` passes a null `this`.
  * Declaration pass: interfaces keep their `extends` (also `B<X>` wrappers, bases imported from other modules through `loadImportedDeclaration`, a
    hook set by `root.ts` that loads the module on demand); `type A = B<X>` binds `B` in the declaring module (`bindAliasTarget`); member lookup follows
    alias -> reference-with-base -> interface. `resolveDeclared` (`interface.ts`) follows generic wrappers, imports and names for bases.
  * Probe `pipeline/context.ts` passes the interface wall; it then stops at `super.enterScope` because the probe ROOT is the base-class module itself
    (not a real cycle: choose another root). Probe `compiler/llvm/codeGenContext.ts` stops at `llvm-ir-ast.ts:653:63` ("source type is not defined").
- 2026-11-15 probe `compiler/llvm/codeGenContext.ts` (402 tests): passes `llvm-ir-ast.ts` 653-658 and now stops at LIBRARY gaps, not type gaps:
  `Math.round` (no `Math` global: needs a dialect class + typing like `NumberRuntime`) at `llvm-ir-ast.ts:663`, and `String.matchAll` at
  `shared/import-cycle-tool.ts:59` (regex runtime: `matchAll`, `replace`, `split(regex)`). Fixed on the way: the aliases `type K = A | B<X> | (C | D)` bind
  nested unions and generic members (`bindUnionMembers`, also when the alias comes before its members), interface members bind references to the defining
  module (`ParamDescriptor<K>[]`), narrowing resolves generic member references (`resolveDeclared`), keys of narrowing are member PATHS
  (`lookupKeyType`; a path narrowed by a check gives the narrowed type to that member expression: `a.b.kind === 'x'` then `a.b.name`).
- 2026-11-15 `Math` + two inference fixes (404 tests; `selfhost/math.test.ts`, `type-gaps.test.ts`):
  * `Math` is a dialect class (`ecmascript-base/number.tsn`: floor/ceil/trunc/round/abs/sign/sqrt/pow/trig/log/exp/min/max/PI/E, libm through new
    `std:libc` entries) and an IMPLICIT IMPORT (`registerImplicitImport({ name: 'Math', when: 'used' })`); the stub built-in `Math` object type is gone.
    `number.ts` stays as a tiny real TypeScript `Math` for `tsc` (string.ts imports it and also runs as JS); the resolver tries `.tsn` first.
    `round` is `floor(x + 0.5)` (JS rounds halves up).
  * `a?.kind` on a union with `undefined` and several object types: absent members no longer read as `any`.
  * an alias that comes BEFORE the interfaces it names (`type LLVMIRValue = LLVMIRConstant | ..` declared above them) binds its members from the module's own
    program (`context.moduleProgram`, set with `pendingTopLevel`).
  * TRIED and reverted: lowering a heterogeneous union (`string | number | boolean`) as the tagged `Value` box. It compiles but crashes: JSObject slots are
    untagged, so a property read typed as the union reads a raw pointer as a box. Needs TAGGED SLOTS (object literals / plain-class fields store `Value`
    when the declared property type is a union / any) - that is wall (2) from rung 9.
  Probe `compiler/llvm/codeGenContext.ts` now stops at `llvm-ir-ast.ts:663` (`type.value` is such a union) and `import-cycle-tool.ts:59` (`matchAll`).
  NEXT: tagged slots for union-typed properties, regex `matchAll` / `replace` / `split(regex)`.
- 2026-11-15 tagged slots for union-typed properties (405 tests; `selfhost/union-slots.test.ts`):
  * A union with a non-numeric member whose members lower to different types now lowers to the `Value*` box (same as `any`;
    `inferred-type.ts`). Numeric-only unions (`i32 | double` from ternaries) still fall back as before.
  * `typeof x === 'tag'` / `!==` narrows `x` when it is a union of primitives / objects / functions (`typeofNarrowFact` in
    `_narrowing.ts`; `binary.ts` gives `typeof x` the narrow key `typeof:<key of x>`). Before, only `unknown` worked (no narrowing).
  * Object literals know their contextual type: `insertImplicitCast` stamps `contextualType` on a literal flowing into a declared type
    (call arguments only for now); `object-literal-emit.ts` boxes a property the declared type holds as a union / `any`.
  * Array literals of unions keep UNTAGGED slots (tuple layout), see `array-emit.ts`.
  * NOT done: contextual type for literals in `const x: T = {..}`, `return {..}`, assignments to union-typed fields (`o.p = 1`), class field
    initializers; `puts(v)` right after a narrowing to string still needs a temp; reads of `Array<union>` elements stay untagged.
  NEXT: re-run probe `compiler/llvm/codeGenContext.ts` (`llvm-ir-ast.ts:663`), then regex `matchAll` / `replace` / `split(regex)`.
- 2026-11-15 probe `compiler/llvm/codeGenContext.ts` after tagged slots (405 tests): `llvm-ir-ast.ts:663` passes. Two more fixes: a `x is T` return
  type (parsed as a binary `is` node in type position) lowers to `i1` (`inferred-type.ts`); interface declarations are hoisted to the front of the
  program in inference (`type-inference.ts`), so `function f(x: Later)` before `interface Later` works (was `Value.push` on `f.blocks`).
  The probe now reaches many more modules and lists a wider set of gaps (first sight, not triaged): `import-cycle-tool.ts:59` `matchAll`;
  `WeakMap` (`_type-match.ts:3`); `stdlib-handler.ts:238` and `ecmascript/llvm.ts:80` ("Property 'new' did not produce a value");
  ternary branch types (`slots.ts:34`, `closure-types.ts:16`: ternary chains returning `boolean` with `||`/`&&` over `type?.kind`);
  "source type is not defined" in `serializer/*RenderPlugin.ts` (`super((input) => input.kind === ..)` lambdas, `core-renderer.ts:58`);
  `numeric-convert.ts:22` `Value.push` (an `any`-typed array receiver); `lambda-expression.ts:27` member on a lambda.
- 2026-11-15 ternary + narrowing fixes (407 tests): the ternary adopts the node its condition returns (narrowing facts were lost, `if` already did);
  `a?.k === 'lit'` narrows `a`; `const f = (x: A): R => .. f(..)` registers `f` before its body is inferred; a ternary whose branches do work now
  emits blocks (was `select`: BOTH branches ran, so `p ? p.x : 0` read null) - constants / variables / plain arithmetic stay a `select`.
- 2026-11-15 `super((input) => ..)`: an unannotated lambda argument of `super(..)` takes its parameter types from the base constructor's callback parameter
  (`inferSuperCall`, 408 tests). Probe `codeGenContext.ts` still lists the `serializer/*RenderPlugin.ts` lambdas: there the base `LLVMRenderPlugin<T>` takes a
  GENERIC callback (`(input: LLVMAstNode) => input is T`-like), so the expected type needs `T` bound from `extends LLVMRenderPlugin<LLVMIRFunction>`. NEXT: that,
  then `slots.ts:34` ternary, `numeric-convert.ts:22` (`Value.push`), `stdlib-handler.ts:238`, `ecmascript/llvm.ts:80`, `WeakMap`, `matchAll`.
- 2026-11-15 `super(lambda)` with generic base (409 tests; `selfhost/union-slots.test.ts`): `inferSuperCall` binds the base's type parameters from
  `class B extends A<X>` (the `extends` node is `{type:'generic', typeParams}`) and substitutes them in the callback parameter before typing the lambda.
  NEXT: rerun probe `compiler/llvm/codeGenContext.ts`, then `slots.ts:34` ternary, `numeric-convert.ts:22` (`Value.push`), `stdlib-handler.ts:238`,
  `ecmascript/llvm.ts:80`, `WeakMap`, `matchAll`.
- 2026-11-15 generic function-type aliases in `super(lambda)` (410 tests): a base constructor parameter typed `Can<N, T>` (`type Can<A, I> = (node: A) => node is I`)
  is expanded with the use's type arguments (`registerTypeAliasParams` keeps the alias parameter names; `inferSuperCall` substitutes, then binds `T` from `extends P<F>`).
  Gap seen: CALLING a field typed by such an alias (`q.can(n)`) fails "Unable to infer return type for call expression ~Can<..>" (not needed by compiler sources so far).
- 2026-11-15 two small walls (412 tests; `union-slots.test.ts`, `type-gaps.test.ts`):
  * `a || b` / `a && b` facts: `binary.ts` concatenated the facts of both operands, so for one key the right fact overwrote the left (`t.kind === 'ptr' || t.kind === 'cstring'`
    narrowed `t` to `C` only). `combineShortCircuitFacts`: where both ran the right fact wins, on the other side a key both narrow is the UNION, a key one narrows is its declared type.
    Fixed `slots.ts:34` ("cannot access to on never").
  * Member types of a class named declarations of ITS module (`currentBlock: LLVMIRBasicBlock | null`); an importer that does not import that name read them as `any`
    (-> `Value.push` at `numeric-convert.ts:22`). Members are now bound at declaration (`declareClass`, also param properties) and at full inference (`class.ts`, instance
    properties). Also `importedDeclarationResolver` (shared by the parser and `root.ts`): the recorded-imports branch returned `undefined` early instead of falling
    through to loading the module, and the root.ts class declaration pass had no resolver at all.
  Still unbound: static properties and METHOD signatures of classes (only instance properties are bound in full inference).
- 2026-11-16 rung 9 wall fixed: a field typed by an unresolved conditional alias (`Parameters<T>` in `lambda-expression.ts`) now lowers to an erased slot (`lowerSemanticType`, `inferred-type.ts`). Test in `selfhost/type-gaps.test.ts`.
- 2026-11-16 rung 9: polymorphic recursion in generic class specialization (`NewExpression<T>` <-> `MemberExpression<..>`) overflowed the stack in `subst`; `specializeClass` now erases args to `any` past depth 12 (`_type-match.ts`). `x.toString()` on any class instance types as `() => string` (`member.ts`).
- 2026-11-16 rung 9 wall 6 DONE: plain generics box `T`. Type parameters of plain (non-native) classes, their methods and free generic functions are renamed `T` -> `T$box`
  once, before inference (`markBoxedGenerics`, `_inheritance.ts`; native classes keep raw `T`); `lowerSemanticType` lowers a `$box` parameter to `Value*` (like `any`), so the existing any-boxing
  converts at every boundary (`convertArgument`/`convertResult` in `erasure.ts`, instantiate/call emit also convert when only one side is `Value*`). A box stored in a slot stays a box.
  `class B extends A<X>` sees A's members with `T` bound to `X` (`class.ts`). `x.toString()` on `T`/`any` types as `() => string` and dispatches on the tag. Tests: `plain-classes.test.ts`. 414 tests.
- 2026-11-16 rung 9, library gaps (tests: `selfhost/library-gaps.test.ts`, 421 total): `Array.from(x[, fn])` desugars in `call.ts` to `x.slice()` / `Set.values()` / `Map.entries()` (+ `.map(fn)`);
  `WeakMap`/`WeakSet` are renamed to `Map`/`Set` in resolveImport (`registerImplicitImport` `exportName`); string methods with a regex (`replace`, `replaceAll`, `split`, `search`, `match`, `matchAll`)
  call the RegExp runtime (`re.replace(s, x)`, `$&`/`$1`/`$$`); regex bug fixed (`insertAt` moved jumps from an EARLIER element: `a\s*z?b` never matched); `Set.union`, `Array.entries()/values()`;
  string enums lower to strings (`op[0]`); `"x" + 1` converts the right operand with `String(..)`; template literals starting with `${x}` get a leading `""`; `export * from` no longer fails in llvmInferType;
  `new Set()` inside collections.tsn kept its constructor's parameter name (hidden-argument rewrite only on declarations).
- 2026-11-16 rung 9 (cont.; 426 tests): `console` global (`node-console.tsn`: log/info/debug to stdout, error/warn to fd 2 via a new libc `write`); rest parameters on plain-class method calls (`emitPlainMethodCall`);
  a method called on a union of plain classes that all declare it is a prototype-chain call (`unionPlainMethod`, `TypedExpression<T>.toString()`); `typeof` narrowing resolves named aliases (`PhaseName | Config`);
  `Record<K, V>` is a builtin generic (indexing gives V; a `generic` alias applied to its args in `resolveGeneric`; lowers like its expansion); `new Box(5)` binds `T` from the constructor arguments
  (the boxed field read/write of a plain generic converts at the use site: `isBoxedTypeParameter`).
- 2026-11-16 rung 9 (cont. 2, after the user's `_monomorphize.ts`; 428 tests): modules that use plain generics declare `class.Value` (`codeGenerator.ts`) and import `Value` (string-usage scans `$box`);
  `findClassDeclaration` sees `export class`; `new Imported(x)` binds `T` across modules; `void x` operator (data, `boolean.ts`; the legacy `VoidOperatorPlugin` is unregistered) and `return <value>` in a void function drops the value;
  `Error.captureStackTrace`; `subst` / `bindReferences` tolerate an undefined type; an instantiation of a class whose module is mid-inference (import cycle) is a nominal `typeRef`.
  `_monomorphize.ts` had four `delete x.y` (not supported by the compiler yet): now `x.y = undefined`.
- 2026-11-16 rung 9 (cont. 3; 430 tests): import cycles. `declareExport` (lazy exports of a module that is mid-inference) now builds enums and annotated `const`s, classes are declared as a shell that is usable at once
  (members as written first, then bound), a request while a class is being declared gets the shell, and a base class of ANOTHER module is not inferred in the derived class's scope. Unannotated lambda parameters are `any`
  (declared type too). Also: `x.constructor.name` (prototype `constructor` + ctor `name`), `"x" + anyValue` prints the box, `narrow` (boolean with facts) lowers as boolean, `abstract` methods in string-usage,
  `new Imported(x)` finds `export class`. A bug in my earlier edit (`defineSingleton` pushed the function twice) was found and fixed.
- 2026-11-16 rung 9 (cont. 4; 430 tests): the serializer plugins compile. `declareExport` registers the parameters of generic aliases (`registerTypeAliasParams`); a name a module does not import (a type reached through
  another module's signature: `LLVMNodeRenderer`, `TypedIsSupported`) is built from the module that declares it (`declaredElsewhere` in `member.ts`, the alias lookup in `inferSuperCall`), so lambdas of `super(can, support)`
  get real parameter types; a member typed by a generic function alias (`walk: SupportedWalk<..>`) is expanded at the call (`expandFunctionAlias`); interface members may have quoted names (`'llvm-serialize': T`, parser);
  `LLVMNodeRenderer` spells out `'llvm-serialize'` (the mapped type over template-literal keys is not evaluated); `"x" + y` does not wrap an unresolved reference in `String(..)`; abstract methods emit nothing.
- 2026-11-16 rung 9 (cont. 5; 431 tests): `Number.parseInt`; barrels (`export * from`, `export { x } from`) resolve in lazy exports (`ImportedDeclaration` takes the re-export source); `declareFromAnyModule` builds names from any parsed
  module with that module's imports; a module's lazy declaration lookup no longer resumes its pipeline when it is already known; `Extract<T, U>` builtin, a named argument of a generic alias is resolved before the conditional is evaluated,
  nested unions distribute, `never` / unevaluated conditionals read as `any` (members) or a JSObject (lowering); an object type without the member (`'type' in node`) reads as `any`; plain-class abstract methods have no prototype entry;
  every `JSObject.*` call self-declares the runtime. The instruction render plugins (`Extract<LLVMIRInstruction, {kind: ..}>`) compile.
- 2026-11-24 rung 9 (cont. 6; 455 tests, commits ede78b5..64c1798): `Number` dialect class (`isNaN/isFinite/isInteger`), `number + string`, `RegExpExecArray extends ECMAScriptArray<string>` with `index`,
  `String.codePointAt`, overload implementations provide params/body/return type, callee-first class walk order (`orderByCalls`), `typeof x === 'string'` on `String`, `Context.defaultSpan` (replaces prototype patching of `addDiag`),
  `Array.isArray` (typed, boxed with new tag 8 `array`, and narrowing of unions), `private constructor`, `extends extendWalker<..>(..)` through imports (`resolveImportedFunction`), `break` inside `switch`,
  contextual lambda typing with explicit type arguments and aliased callback types (function types keep `typeParams`), walker parameters annotated in ~19 plugin files, `_type-match.ts` avoids spread of a Map.

## Moved from the plan on 2026-11-27 (verbatim, in order; milestones 1-7 of rungs 9 and 10)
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
1. DONE 2026-11-24 (HEAD c77aed6): `_type-match.ts:108` (a guard-clause narrowing leaked from one `switch` case into the next: every case body is now its own scope), `Partial/Required/Readonly<X>` in an interface `extends` (pass-through in `interface.ts` and `_declare.ts`),
   `operator-registry.ts:93` (the infix operator lookup cache was reused with another precedence: `p(b = a === 1 || c === 2)` grouped `a === (1 || c === 2)`; fixed in `infix-plugin.ts`, test in `precedence.test.ts`).
   `_type-match.ts:1009` DONE: `X ?? []` on an array of a generic (`classType.typeParams ?? []`, `TypeParam<Kind>[]`) reads as `never` (the `??` return type `Exclude<T1, null|undefined>` is left unevaluated); worked around by `(.. ?? []) as TypeParam<Kind>[]` in `specializeClass` and `specializeFunction`. ROOT NOT FIXED: other `?? []` sites (`_type-match.ts` ~1170, ~1428) may hit it.
   `a?.b.c` DONE (2026-11-25): `MemberPlugin.can_parse` ignored `minPrecedence`, so the right operand of `?.` swallowed `.c` (`a ?. (b.c)`); a call on an optional chain read as "source type is not defined". `JSON.stringify` DONE as a placeholder runtime (`json.tsn`, returns `"<json>"`, only for error messages). `compiler.ts` no longer uses iterator-helper `.values().map`.
   Walls in the probe now (after the above): `module-scheduler.ts:46` (static `[]` field, passes in isolation, so order dependent), `stdlib-handler.ts:245` ("indexing a primitive": `stdlib[functionName as keyof typeof stdlib]`), `_type-match.ts:1159`, `serialize/member.ts:15` ("success on primitive boolean": `composer.serialize` return type), `constant.ts:44` (`instanceof RegExp` unsupported: only plain classes), `type-alias.ts:48` ("No constructor signature for 'Closure'"), cascades `variable-declaration.ts:79`, `_monomorphize.ts:178`.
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
   STARTED 2026-11-17: `proxy.tsn` (`Proxy<V>` + `ProxyHandler<V>`, get/set/has over a string-keyed record) registered as an implicit import FROM `extensions/typescript.ts` (not llvm.ts). Probe: `src/test/selfhost/proxy.test.ts` (todo).
   DONE 2026-11-17: `unknown`/`any` record slots are tagged: writes through `t["a"] = v` / `t[k] = v` box (`holdsBoxes` in `binary-emit.ts`); reads follow the DECLARED index-signature type, not the narrowed one (`readsBoxedSlot` in `member-emit.ts`: `t["a"] = "x"` narrows the read to string but the slot holds a box); a constant key falls back to the index signature in LLVM member inference; a ternary typed `unknown` boxes concrete branches. Tests: `dynamic-keys`, `any-value`. 443 tests pass.
   `proxy.test.ts` (method form `p.get("x")`) passes with the non-generic `Proxy` (`target: { [key: string]: unknown }`, traps typed `unknown`).
   DONE 2026-11-17 (dispatch): property hooks. A plain class that defines `__get(key: string)` / `__set(key, value)` / `__has(key)` answers `o[k]`, `o.name` (for names the class does not declare), `o[k] = v`, `key in o`; the core knows no class name (`class.ts` sets the index signature from `__get`; `member-emit.ts`, `binary-emit.ts` call the hook). `proxy.tsn` uses them. `in` on plain objects now emits `JSObject.has` (runtime-key `in` gap closed); the `in` operator lost a stray `replace` hook that turned `k in o` into `k`. 445 tests pass (`proxy.test.ts`: get / set / has).
   DONE 2026-11-17: `delete o.x;` / `delete o[k];` (statement form): operator declared in `extensions/typescript.ts` (replaces the parse-only `DeleteOperatorPlugin`, now unused), emitted by `unary-emit.ts` without reading the operand; `__delete(key)` hook, else `JSObject.remove` on plain objects. `Proxy` has `deleteProperty`.
   DONE 2026-11-17: `Proxy<T extends Record<PropertyKey, unknown>>` (T = target). A type parameter of a plain class/function constrained to an object type is renamed `T$obj` (like `T$box`, see `_inheritance.ts`) and lowers to a `JSObject` pointer, not a tagged box, so index / `in` / `delete` work on it.
   DONE 2026-11-18: `ownKeys` trap (default: the target's own names): `Object.keys` / `Object.values` / `Object.entries` and `{ ...proxy }` go through a fifth hook `JSObject.onKeys` (C-string array) and `ownKeyList()`; `Object.values(unknown record)` and `xs[i] as T` on an `unknown[]` read tagged boxes; a spread of a hooked class keeps its index signature. 451 tests pass.
   Proxy NOT done (on purpose): `apply` / `construct` (function and class proxies need a callable exotic object = dynamic call of a closure by the runtime, item 2 below), `for..in` (not implemented for plain objects either), `getOwnPropertyDescriptor` / `defineProperty` / `getPrototypeOf` / `setPrototypeOf` / `isExtensible` / `preventExtensions` traps, `Proxy.revocable`, symbol keys, typed (non-`unknown`) records behind a proxy.
   DONE 2026-11-18 (self-host probe, 453 tests): `_declare.ts` compiles entirely (`importedDeclarationLoader?.(..)`: alias of a function type declared in another module, optional call of a function value = null-guarded; module-level `let` of an imported module works). DYNAMIC CALLS: `o[key](args)` / `o[key]?.(args)` (`emitDynamicCall` in `call-emit.ts`): the closure is read by a name computed at run time, arguments go in as slots by their static type, the result is boxed by the CLOSURE's own return kind (`flags >> 8`, set by `emitClosure`, boxed by `Value.fromDynamic`), a missing callee is `undefined`; the call has type `unknown`. Also: methods without annotation and without `return value` are `void` when hoisted (`addDiag`); `x.m!(..)` on an optional method of a plain object; `xs.map(m => ..)` on a receiver named `Array<P>` (the class parameter `T` binds to the reference's argument); type parameters constrained to an interface / plain class / `Record` are `$<Decl>$obj` JSObject pointers and their members follow the constraint (`context.pass` on `TContext extends PipelineContext<..>`).
   a. DONE 2026-11-17 (transparent proxies, 447 tests): `JSObject` has four optional hooks (`onGet` / `onSet` / `onHas` / `onDelete`, C-string keys, `Value` boxes) that `get` / `set` / `has` / `remove` consult first; names starting with `__` are internal and never trapped (`Proxy` keeps `__target` / `__handler`). `Proxy`'s constructor installs them with `JSObject.makeExotic(this, ..)`, so `new Proxy(t, h)` is an ordinary record: `w[k]`, `w[k] = v`, `k in w`, `delete w[k]` reach the traps whatever static type the reference has. LIMITS: values cross the hooks as tagged boxes, so only `unknown` / `any`-valued records are consistent (a typed record `{[k: string]: string}` reads a box as a raw slot); `Record<string, unknown>` spelled through the alias loses its type arguments before emit (`readsBoxedSlot` cannot see `unknown`): use `{ [key: string]: unknown }` meanwhile. Was: a Proxy must be TRANSPARENT: `wrap(e)` returns `T` and callers index it as a plain record (`w["a"]`), but `new Proxy(..)` returns a `Proxy` instance (a JSObject whose own keys are `target` / `handler`), so the read misses (null / segfault). Needs exotic dispatch at JSObject level: `JSObject.get/set/has/remove` consult an optional trap object stored on the target-side object (and `new Proxy(t, h)` returns a JSObject, not a `Proxy` instance). Design question: JSObject keys are C strings (`ptr`), hooks take `ECMAScriptString` (js-object.tsn cannot import string.ts without a cycle: check).
   b. DONE 2026-11-17/18: object-literal method shorthand is a function value (parsed as an anonymous declaration, like `m: (x) => ..`); `new C(.., { m(a, b) { .. } })` takes the unannotated parameters from the constructor's parameter type, bound by the other arguments (`instantiate.ts`: also reads a generic interface of the class's own module through its exports + `lookupTypeAliasParams`). Calls already did this for lambda arguments; object literal arguments of CALLS still do not.
   c. DONE: `Reflect` (get / set / has / deleteProperty, `reflect.tsn`, registered by the `typescript` extension); traps get `receiver`. Not done: symbol keys, `ownKeys`, `apply` / `construct`, `getPrototypeOf` / `defineProperty`. A module whose only closure mention is a struct field (`JSObject` hooks) now declares `class.Closure`.
   d. `depth = 0` then `depth > 4` in a function without annotation: 'Unable to determine result type for >' (a default parameter takes the literal type; annotated `depth: number = 0` in `_inheritance.ts` meanwhile).
   Also done on the way: `in` / `delete` unbox an `unknown` / `object` operand (`asPlainObject`), so `'kind' in value` works on narrowed unknowns (it silently returned the key before); generic FUNCTIONS get `T$obj` like classes.
**Rung 10 status (2026-11-25, later).** Cleared: `fileURLToPath` / `import.meta.resolve` (now `src/shared/source-root.ts`), call spread in `delimited-plugin.ts` (explicit arities up to 4), `fs.accessSync` (now `existsSync`), `string-plugin.ts:57`, `stdlib-usage.ts:159`. Driver run = ~1-5 min. Walls left: (1) INDEXED ACCESS ON A BOXED `any` (`imports[0]` in `export-declaration.ts:104`, `argType.typeArgs![i]!` in `_type-match.ts:264`, `e[0][2]!` in `variable-declaration.ts:29`): `member-emit.ts` ~371 reports "Indexed access is not supported on class.Value". Needs a runtime `Value.indexAt(value, i)` (tag 8 array -> element box, tag 3 string -> charAt, object -> property by key); isolated repros with typed sources pass, the real graph types these as `any`. (2) `serialize/index.ts:65` `serializer.serialize(..)` typed boolean. (3) `super.firstTimeInitialize` on an imported base (`ownership.ts:57`).

**Rung 10 status (2026-11-25, evening).** Cleared since the last note: boxed indexed access (root cause: a generic interface of another module lost its type arguments, `Result<X>` through an imported signature: `resolveGeneric` now reads the declaration with `declareFromAnyModule`; the three sites also got source workarounds), `super.method(..)` / `super(..)` on a base whose module is still running (import cycle: `vtable.ts` `declareFromClassDeclaration` builds the declaration from the class declaration; class modules of signature-only classes are now registered), `xs?.join(sep)` on `T[] | undefined`, `fs.accessSync`, `for-of` over `a ?? []` spread, `serialize/index.ts`. Error messages for indexed access on a box, `super.x` and unresolved call return types now say what they found.
Single wall left in the driver run (~3 min): `_type-match.ts:1904` `previous.operator` in `unionOverload.reduce((previous, current) => ..)` (accumulator typed `TFunc & Partial<Operator<Kind, ExpressionLite>>`: a generic intersection reads as `i8*`: "Cannot access member on non-struct type"); the same function uses call spread `findOverload(functions, ...args.slice(0, i), member, ...args.slice(i + 1))` (still a gap). More walls will probably sit behind it: each driver run shows only the first emit failure per function.

**Rung 10 status (2026-11-25, night).** Cleared since the last note: `findOverload` union path (no call spread, no reduce on a generic intersection), import specifiers that START with `type` (`typesEqual` was parsed as modifier `type` + `sEqual`: a real parser bug), `'abc'.length` (member of a string literal: the emitted pointer decides, not the `i64` placeholder), exports of a module still running are built from its program (`exportOfModule`), an imported VARIABLE used as a receiver is not mistaken for a static class access, `crypto.randomUUID` (`node-crypto.tsn`), typeof narrowing / array type plugin / infix describe / punctuation token types / stdlib-usage program statements, `Object.freeze` marker.
Wall left in the driver run (~4 min): `json-plugin.ts:43` `newArrayStartToken.registerKeyword(parser)`: semantic inference DOES set the call's type (`void`, checked with a debug print), but the llvmInferType phase finds no semantic type for that call node (`getSemanticType` = none), so it reports "Unable to infer return type for call expression registerKeyword (semantic type: none)". It does not reproduce with a small driver (`NewArrayPlugin` alone) nor in an isolated two-module test: look for a module whose AST was parsed or cloned twice between the inferType and llvmInferType phases of the full graph (the record replaced by a later parse while an older run was still going?).

**MILESTONE 4 (2026-11-26): the extension driver compiles to IR.** `node dist/cli.js tmp-selfhost-drv/main.tsn -c compiler.config.json -o p.ll` (driver: `new ExtensionLoader<any>(); loader.registerExtension(BaseExtension)`) prints "Compilation successful!" (~1 min). Cleared in this stretch: class inference once per inference CONTEXT (a module inferred again by another context lost its types: this was the `registerKeyword ... semantic type: none` wall), `ECMAScriptString` receiver of lowered string calls is a marker object (`ECMAScriptStringMarker`), a synthesized string call is typed again on a re-walk, operator `.parameters` views, `getStandardLibrary(string)`, `ClassMethod` spelled out, several `?? []` / for-in / union-member reads in `string-usage.ts`, `containsTypeParam` tolerates holes.
NEXT (rung 9 proper for this graph): `llc` rejects the IR. First error: `compiler.ll`: `define internal i1 @lambda.55(i8* %__env, %class.ECMAScriptString* %phase) { ... ret %class.ECMAScriptString* %phase }` = `phases.filter(phase => typeof phase === 'string' || phase.enabled)` in `compiler.ts:111` (`||` over a `typeof` test and a member read of an `any` value returns the operand `phase` where the lambda is typed `i1`). Runtime gaps found on the way (all with `any`): (1) reading a property of a boxed `any` object crashes (`const o: any = xs[1]; o.enabled`); (2) an array literal passed straight to an `any[]` parameter does not box its elements (`typeof` on them reads 'bad'); (3) `Tables[name]` with `name: keyof typeof Tables` (a parameter typed by a union of literals) crashes at run time (worked around in `getStandardLibrary`, test `record-from-table.test.ts`).

**Rung 9 status (2026-11-25, afternoon).** Cleared: `a || b` where the result is a boxed `any` now boxes an `i1` operand (`binary-emit.ts` `toResult`); `Boolean(x)` rewritten to `!!x` kept no `overloads`, so `unary-emit` returned the operand (`unary.ts` records the resolved operator). `compiler.ll` passes `llc`. 495 tests pass.
First `llc` errors left (driver graph): (1) `switch` on a boxed `any` / union value (`switch.. %class.Value*`: ecmascript-string-cstring, string-usage, class-declaration, _monomorphize, _narrowing, _type-match); (2) `sext i32 @BraceBlockStatementPlugin` (a class used as a value, function-declaration); (3) `%undefined` operand (destructuring.ts).

**Rung 9 status (2026-11-25, late).** Cleared: `switch` on a boxed `any` / `unknown` / mixed union uses the `===` condition chain (it was an LLVM `switch` on a pointer); the rewritten case test was dropped because binary inference edits in place and returns no `output` (`switch-statement.ts`). Test `switch-boxed`. 496 tests pass. Left from the `llc` list: (2) `sext i32 @BraceBlockStatementPlugin` (class used as a value), (3) `%undefined` operand (destructuring.ts).

**Rung 9 status (2026-11-25, night).** NOTE: fresh driver IR is `tmp-selfhost-drv/.._src_*.ll` (the `src_*.ll` files beside them are stale). Cleared: `switch` errors (all modules), class used as a value in `function-declaration.ts` (`parseWith` / `canParseWith` now get an instance found by `instanceof`; a class is still not a value in the dialect), `visibility` read as `i1` (`findMemberQuietly` dropped `explicitOnly` through a `typeRef`, so an aliased index signature beat a declared member). 497 tests pass. `llc` errors left: (1) `getelementptr %class.Value, ..., i32 -1` (monomorphize, delimited-plugin), (2) `%undefined` operand (destructuring.ts:592, closure load), (3) `ExceptionRuntime.current()` numbering (infix-plugin).

**MILESTONE 5 (2026-11-25, night): the extension driver compiles, links and RUNS natively.** `node dist/cli.js tmp-selfhost-drv/main.tsn -c compiler.config.json -t x64 -o drv && ./drv` prints `registered` (`new ExtensionLoader()` + `registerExtension(BaseExtension)`), exit 0. 263 modules pass `llc`; ~70 s. Cleared since the last note: `property write through a boxed any` (unbox the receiver, `binary-emit.ts`), `try` as the unbraced body of an `if` (catch body emitted twice), no forward references to later local consts (destructuring: holder `expandRef`; `_monomorphize.ts`: move the definitions up), internal linkage for module-private globals / functions (`export-declaration-emit.ts` marks `exported` on the declaration it wraps; a list export `export { f }` of an unexported function is NOT handled: it would become internal), unique export names (`stringOperators`, ..., `unionOperator`, `typeReferenceHook`: two modules exporting the same name clash at link time, a real per-module symbol mangling is still to do), `super(..)` pads missing optional arguments with `undefined` (was garbage: crashed `escapeRegex` at module init). 500 tests pass.
Known gap found on the way: `cond ? 'none' : this.esc` with `esc: string | undefined` prints garbage (ternary of a string and a `string | undefined`).
NEXT: make the driver do real work (parse a small file through `Parser`, run a phase), then lower the walls of `parser/parser.ts` listed in rung 10.

**Rung 10, parse driver (2026-11-25, late).** `tmp-selfhost-drv2/main.tsn` builds a `Parser` (`new Parser<any>({ loader })`, `registerPlugin`), parses `2 + 3 * 4` with `parseExpression` and prints the top operator. The host compile of its graph (~55 s, `-t x64`) now gets past the crashes: `new Token('async')!` (a `!` after `new` made the instantiate hold a binary expression: dropped in `class-method.ts`), `String.raw` (no type: plain string in `type-alias-declaration.ts`), `'name' in baseType ? baseType.name + '[]'` (the narrowed `name` has a negated type: cast in `array-plugin.ts`). It then ends with ~30 diagnostics and no binary (`tmp-selfhost-drv2/run.log`). Walls, grouped: (1) Node globals with no declaration: `TextEncoder` / `.encode` (string-emit.ts:132, core-renderer.ts:58), `URL` (source-root-node.ts:7), `matchAll` (ModuleRenderPlugin.ts:39), `startsWith` on `string | number | symbol` (type-inference/member.ts:33); (2) `this.method()` / `.walk` receivers of a class whose base is another module (lifetime.ts:33, lowering.ts:63); (3) `cannot access length on Map` (llvm `_type-match.ts:104`, the `(b as any).fields.length` after a `case 'type'` narrowing), `cannot access loc on String` (ternary-emit.ts:154); (4) `??` inference (type-inference/class.ts:497), indexed access on a boxed `any` (call-plugin.ts:54), array element with no LLVM value (class-property.ts:90). Several of these may be knock-on effects of one cause: fix (1) and (2) first and re-run.

**Rung 10, parse driver, round 2 (2026-11-25, night).** Cleared in source (no compiler change): `TextEncoder` -> `src/shared/utf8.ts` (`utf8Bytes`, the dialect has no `>>`: arithmetic only), `matchAll` -> `exec` loop, `toFixed(1)`, `member.startsWith` on `string | number | symbol`, `for (const [a, b] of [[x, y], [z, w]] as const)` (tuple destructuring: indexed loop), `[...xs ?? []]` / `[a, ...f()]` (array literal with spread), `-(x.value)` on an `any` constant, `Array.from(it, fn)`, `x?.y!`, `(b as any).fields` after a `switch (a.kind)`, an alias to a class declared later (`LLVMLoweringRoot`), an arrow class field that uses `this` (`lifetime.ts` `walk` is a method now). The host compile now reaches ~25 more modules and ends with ~25 diagnostics (`tmp-selfhost-drv2/run.log`); the walls are no longer crashes but: indexed access on a boxed `any` (root.ts:63, if-statement.ts:116, call-plugin.ts:67, llvm `_type-match.ts:119`: a general `Value.indexAt` is the real fix), `Module fs does not export stat`, `URL`, `No constructor signature found for 'Closure'` (type-alias.ts:48), `ECMAScriptArray.map` function type (enum.ts:25), `this`-static receiver `TypeInferenceMemberExpressionWalkerPlugin.getMember`, ternary branches without a value (unary.ts:87). Next best step: implement `Value.indexAt` (tag 8 array -> element box, tag 3 string -> charAt) in `member-emit.ts` ~371: it clears four sites at once.


**MILESTONE 6 (2026-11-27): the natively compiled parser parses `2 + 3 * 4`.** `tmp-selfhost-drv2/main.tsn` (loader with the five extensions, `new Parser<any>({ loader })`, `loader.registerPlugin(parser)`, `parser.parseExpression(new StringCursor('2 + 3 * 4'), new ParseContext('memory:1'))`) compiles (~90 s, `-t x64`), links and prints `+` for the top node and `*` for its right child. Read the result through `const holder: any = result; const ast = holder.output as BinaryExpression` (a typed read of `PipelineRunResult.output` is a raw slot, the field holds a tagged box: see below). Run it with `lldb -b -o run ./drv` (stdout is buffered).

Compiler fixes of the stretch (each has a test in `src/test/selfhost/`): boxed args of dynamic calls (`Value.rawSlot`); `return` / `break` / `continue` out of `try` run `finally` and pop the handler (per-function `tryStack`, fresh scope blocks when a `finally` is replayed); `a.m?.(x)` tests the method; accessors of declared-only classes; `x = undefined` stores null; closures declared `any` box their result by their return kind; `Array.push` rest element is the element, not its type arguments; generic interface methods take boxed values; a derived class without a constructor forwards to `super` before its field initializers; `??` on a boolean; number returned from a boolean callback (`some(g => g.items.length)`) is truthy; optional chains short-circuit the whole chain; a `new` without type arguments takes them from the declared type (`Map<string, T> = new Map()`: string keys compare by content); object literals returned / stored into typed variables / array elements / rest arguments keep the declared property representations (a union property is a tagged box), and property types of declared aliases (`tokenType: TokenTypes`) are bound in the declaring module; generic alias parameters renamed in place (`K$box`) still bind; member types of `import type` aliases that sit in an import cycle are found through the loaded modules; `readsBoxedSlot` only for `Record` receivers.

LESSON (box vs raw): the same slot is written and read through different static types; every mismatch crashes far from its cause (`findOwn` on a `Value`, a string that is never equal, `Map.find` on null). Look at what the WRITER knew (object literal contextual type, `pass<T>` through an interface) before looking at the reader. Debug recipe: lldb batch scripts + `image lookup -a` on the frame-pointer chain; fresh per-module IR is `tmp-selfhost-drv2/.._src_*.ll` after a `-t x64` run (the `src_*.ll` beside them are stale).

NEXT: the same driver on a whole small file (`parse` of a statement list: `Parser.parseProgram`), then the semantic phases natively.

**Rung 10, program parse (2026-11-27, later).** Driver `tmp-selfhost-drv2/main.tsn` parsing `const x = 1 + 2;\nfunction f(..) {..}\nexport function main(): i32 {..}` with `parseProgram` now gets through `const x = 1 + 2;` (variable declaration plugin, destructuring helper, `asExpression`) and stops in `asStatement` -> `unwrapParsedNode` -> `isPipelineRunResult` (`JSObject.has` on a value that is not a `JSObject`: the `output` of a statement result is not the object `asStatement` expects). More compiler fixes since milestone 6 (tests in `src/test/selfhost/`): generic interface parameters are `T$box` like plain classes (`Result<T>.output` is a box for writers and readers; `member-emit.readsGenericSlot`); `import type` interfaces / aliases of other modules are found through the loaded modules' exports when a phase cannot bind them (`readsGenericSlot`, `findMemberAcrossModules`, `exportedAliasByName`, `declaredPropertyType`); `new Map()` takes its type arguments from the declared type; a static method named like an instance method has its own symbol (`Class.name$static`); `for` body ending with a jump; `??` / ternary into a boxed result boxes concrete branches; `as` / `satisfies` / call arguments contextualize object literals; `Object.entries` in `toTokenModifiers` is a `for in`.
NEXT: print `statements:` for the three-statement program; then `parseProgram` on a real file (`examples/hello-world.tsn`).

**MILESTONE 7 (2026-11-27): the natively compiled parser parses a program.** `parseProgram` on `const x = 1 + 2;` + `function f(a: number): number { return a * 2; }` + `export function main(): i32 { return 0 as i32; }` returns 3 statements (driver kept in `tmp-selfhost-drv2/main.prog3`). Fixed on the way: no call spread (`declarations.push(...f())` pushed the array itself: loop), uninitialised `let` is `undefined` (was stack garbage: `modifiers` in `parseParams`), `BuiltInTypes[typeId]` through a string-keyed view, `'^'.padStart` in the no-plugin message, rest-position arguments of a call whose rest type is the `Array` class contextualize literals (operators declared inline in `operatorPlugin({..})` were stored raw while `tokenType` is read as a union box). NEXT: `parseProgram` on `examples/hello-world.tsn` read from a file, then run the semantic phase natively.

## 2026-11-30: the native parser reads `hello-world.tsn` from a file (2 statements)

The compiler's sources had grown (ownership, generators, boxing) since milestone 7 and no longer compiled. Fixed in the compiler (each with a test in `src/test/selfhost/`):
a method signature in an inline object type had no type (`inline-method-type`); members of a generic type named without arguments; a cast from an unresolved `T | undefined`;
`x instanceof Map` / `Set` on a value, from the kind its `JSNative` wrapper records (`instanceof-collections`); `return voidCall();` (`return-void-call`);
`for..of` over `Set | undefined` (`for-of-optional-set`); bare `return;` in a function with a result (`bare-return-value`); a ternary of `void` branches ran both (`void-ternary`).
Worked around by source edits: `findLast`, `findLastIndex`, `at`, `splice(0)`, `Number(x)`, `BigUint64Array` (now `doubleBits`), `every(Boolean)`, array destructuring of a call,
writing a static field of an imported class, calling a field that holds a function, module-level arrow constants used before their declaration or without a return type,
`a && f(a)` / `cond ? [..] : set` / `string ?? true` where the two sides have no common slot, spreads of a `Set | undefined`, `as never` option casts.
Not tried: the same build with the collector (`vendor/bdwgc` is empty in this checkout).

Same day, step 2 started: the driver `tmp-selfhost-drv2/full.tsn` (the whole compiler, `importModule` on `hello-world.tsn`) compiles, links and runs natively through `parse` into `resolveImport`.
Fixed on the way (compiler, with tests): `Set` / `Map` keys typed by an alias or a literal union compared by pointer (`collection-alias-keys`); a `boolean` parameter with a default
read an explicit `true` as omitted (`boolean-default-parameter`); `process.argv` / `cwd()` handed out C strings as `string`.
Source edits: the phase sort of `Compiler` (plain loops, names read into `string` locals), `registerPlugins` given arrays (a `Set` cast `as any` is not adapted to `Iterable`),
a plugin's `phaseRoot` read through `any`, executed phases copied key by key (computed key in a spread literal), call spread in the `owned` modifier registration,
`!phases ||` before `Array.isArray` (static answer, true for a missing value), `parseProgram` narrowing `context` through its own binding.

Later the same day, further into `resolveImport`. Fixed in the compiler (each with a test): `a ?? b` always evaluated `b` (`nullish-lazy`); a module's top-level statements
(`register(x);`, `if`, loops) never ran, only variable initializers did (`module-level-statement`); `instanceof` bound looser than `&&` and `||`, so
`a instanceof Map || a instanceof Set` was `(a instanceof Map || a) instanceof Set` (`instanceof-precedence`).
Source edits: the import tree walk of `global-imports.ts` reads arrays through `any`, skips `Map` / `Set`, and reads `type` / `kind` as `unknown`.
`resolveImport` now passes the import walk and starts parsing the runtime modules. Also fixed (with tests): `any === 'text'` was compiled as a string comparison (`any-string-equality`);
`instanceof RegExp` on a value (box tag 13).
Type inference of `hello-world.tsn` and the array runtime now runs to completion natively. Fixed (each with a test): `key in object` did not see accessors (`in-accessor`);
a value narrowed to an object but holding an array / string / native object is read as having no properties, `Object.keys/values/entries` list an array's elements (`object-read-on-array`);
`super.method()` with an omitted optional argument passed a garbage register (`super-omitted-argument`); `f(...xs)` into a rest parameter passed the array as one element,
the walker dropping the spread node (`call-spread-rest`). Full suite: 1023 pass, 0 fail, 6 todo.
The native compiler then passed lowering, stdlib usage and string usage. Fixed: a function value called with fewer arguments than it declares read garbage registers (`closure-omitted-argument`);
`===` on a field declared `string` that holds an object read it as text (`string-typed-object`).
Also: `x === null` was true for a missing value, so every class without a base skipped inference (`class-without-base-inference`, now an explicit `failed` flag);
a `Set` / `Map` built from data without type arguments compared string keys by pointer (`collection-from-data-keys`).

Type inference of the array runtime then completes natively. Fixed (each with a test): a `case` without `break` jumped to the end of the `switch` instead of falling through (`switch-fallthrough`;
the `case x => ..` form still runs its own body only); `new Map()` / `new Set()` typed by a return type, parameter, later assignment, `??=` or ternary compared string keys by pointer
(`collection-contextual-keys`); a `...rest` method called through an interface got no rest array (`interface-rest-call`); `typeof` of a missing `string` / function said `'string'` / `'function'`
(`typeof-optional-string`).

The native compiler then compiled the whole array runtime. Fixed (with tests): `xs?.find(f)` crashed on a missing array (`optional-find`); an arrow returning a non-boolean to
`every` / `some` / `filter` / `find` read as `false` (`callback-truthiness`). Source edits: member lookup by index uses the name as text; method parameter lists in
`class-declaration-emit.ts` use typed loops; `callableParameters` has a named element type.

## 2026-11-30: the native compiler compiles `hello-world.tsn` (all phases)

Last walls, fixed with tests: `new Map(map)` / `new Set(set)` gave empty collections (`collection-copy`); `a?.b.find(f)` and `find` on a possibly missing array crashed (`optional-find`);
`Map<string | number, ..>` / `Set<PropertyKey>` compared text by address (`union-keyed-collection`, new key kind 2 in `collections.tsn`). Source edits: struct names read as `any` go
through `String(..)` before `replace` / `match`; property maps spell their key type. The IR it produces has not been written out or compared yet.

## 2026-11-30: the native compiler's IR matches Node's byte for byte (hello-world)

The one difference found: `slotSize`, imported inside an import cycle, was read raw while its module stores it boxed (`cyclic-numeric-const`); exported numeric constants of the compiler
are also annotated `: number`.

## 2026-11-30: still identical after merging the `JSValue` IR type from upstream

Pulled `origin/self-host-llvm` (`JSValue` is its own IR type, `--check-values`). The runtime additions are typed `JSValue` where the check asked for it, and `irKind` is annotated
`: string`: its `Exclude<..>` return type was not a string natively, so every kind comparison was false. The five IR files for `hello-world.tsn` match Node's byte for byte again.

## 2026-12-01: self-compile walls with the collector

Aimed at compiling `tmp-selfhost-drv2/full.tsn` (the whole compiler, 403 modules). Memory: the runtime recompiled regexp literals on every evaluation and `push` reallocated per call
(`regexp-program-cache`); the collector crash was `[].at(-1)` reading outside the array (`array-at-bounds`), not the collector.
Walls: operator `parse` hooks called through `parser/plugins/parse-hooks.ts`; `==`/`!=` on strings read `context.getType` into a variable and lost the receiver; `path.resolve`
ignored the working directory; a `\0` in a string literal was not counted in its length (`string-embedded-nul`); `importClassLayout` looped over a Map iterator with `.length`,
so Node skipped the nested struct layouts natively imported.
Speed: positions in non-ASCII strings were rescanned from the start on every `codePointAt` (`string-non-ascii-positions`); `^` patterns were retried at every position
(`regexp-anchor`). The small test inputs give IR identical to Node's and went from about 40 s to 5 s.

The first full run with those fixes parsed all 404 modules (17 min, under 1 GB) and crashed in `inferType`: `plain.members.every(..)` in `string.operators.ts` was called as a property
of a plain object. Any file under `ecmascript-base/` was treated as runtime (no dynamic member dispatch, native numbers, no box storage), including the compiler's own `.ts` sources
there; `isRuntimeSource` (`shared/source-root.ts`) now means the `.tsn` files and `string.ts`. `cli.ts` still matches the folder for its object cache and module init order.

Next wall (all 405 modules parsed): `xs.join(sep)` and `xs.reduce(f, init)` did not type natively. `new Set(params.map(p => p.name))` in `call.ts` has an element type the
inference cannot name, so the set compared by address and never found `U`. A `Map` / `Set` whose key type is unknown (none, `any`, `unknown`, a type parameter) now compares
text by content (`untyped-keyed-collection`). `join`, `reduce` and `node:path` programs then give IR identical to Node's.

Next wall (56 modules emitted): `typeArgs.some(a => a === undefined)` in `subst` crashed. `typeParams` was unannotated, so natively `any`; typed like `specializeClass` does.
The runtime gap behind it (a bad element in `map` / `some` on an `any` array) is not reproduced yet, see the plan.

Cause of that gap and of the next crash in `bindTypeParams`: array reads were not bounds checked, so `actual.parameters[1]` of a one-parameter function read past the elements.
Reads of reference elements are now `undefined` out of range in program modules (`array-index-bounds`); number and boolean elements still are not checked.

Next crash (133 modules emitted): `Value.stampArray` wrote the element kind into a value only believed to be an array, overwriting half of a plain object's `keys` pointer.
It now stamps only objects whose header says array (`array-stamp-non-array`).

Next wall (142 modules emitted): `argument 2 must be an object`. A call through `any` refused an array, string or function where an object was declared; JavaScript passes
it, so it now goes in as it is (`any-call-object-argument`). Numbers and booleans are still refused.
Seen on the way, not fixed: assigning a top-level function directly to an `any` constant (`const f: any = label`) emits IR `llc` rejects.

Next wall (144 modules emitted): `Number(v.value)` after `v.kind === ..` found no overload. `PropertyKey` was unknown to the compiler and lowered as a plain object, so
`typeof key !== 'string'` was true for every key and `discriminantNarrow` gave up at once: no discriminated union narrowed natively. It is now `string | number`
(`property-key-typeof`). Seen on the way, not fixed: a `string | number | symbol` narrowed to string reaches `puts` as the string object, not as a C string.

## 2026-12-01 (night): the compile of the whole compiler took hours; speed

The first full run to get past the type inference (408 modules) took 100 minutes to compile and then did not finish writing the first IR file. Profile of the native compiler:
the collector (35%: the heap holds the whole program, marked again and again), file probes (14%: `existsSync` is an `fopen`, and every import resolution probed up to four extensions),
and property-name compares. Changes: the heap grows by as much as it holds before a collection (`GC_set_free_space_divisor(1)`), byte buffers are allocated for the collector
not to scan (`__tsn_calloc` with size 1), `resolveImportPath` remembers where a relative import ended up, and a long string result gets room to grow so `text += piece` extends it
in place (`string-append-in-place`; `address()` / `view()` of `Uint8Array`). CPU of a 10-module compile fell by about a third.
Not done: parallel marking (built, no gain at that heap size); the compare of property names is still `strcmp`.

First complete native compile (`parser.ts` and its 237 modules, 91 minutes, 40 MB of IR written): three modules and everything importing them were missing from the output. Cause:
`"x" + value` of a `string | undefined` (`strValue += source.char` in `enum-declaration.ts`) was rewritten into a `String(..)` call the native inference could not type,
because the "is this text already" test of `string.operators.ts` called `.every` on an untyped list (dynamic members dispatch gave the wrong answer natively; the same code is right
in a small program, so the dispatch itself still needs finding). That test is now two typed helper functions. The compare with Node's IR, once names of temporaries and module
priorities are normalised (counters that depend on compile order), is in progress.

## 2026-12-02: the native compiler compiles the whole compiler (406 modules)

`self-gc-drv` (the compiler compiled by itself, native, with the collector) compiled `tmp-selfhost-drv2/full.tsn`, the compiler's 406 modules, in 64 minutes (Node: 2.5 minutes),
with a peak of 13 GB, and wrote the IR of all of them. Against Node's output, with the counters that depend on compile order normalised (`tmp-selfhost-drv2/compare.py`):
381 files identical, 25 differ (lines of difference: 2 to 460). What got it there tonight: a `\0` in a literal, `PropertyKey`, bounds checked reads, `stampArray`, the typed
text test of `string.operators.ts`, a collector that collects less often (larger heap), in-place string appends.

## 2026-12-02: where the time of the native compiler went (`tmp-selfhost-drv2/phases.py`, `mkprof.py`, `allocreport.py`)

Measured on the 237 modules of the `parser.ts` graph, alone on the machine; the phase trace now carries a time in milliseconds. Node: 116 s. Native, first measurement: 2181 s (37 min wall).
Parse was 45% of it (81 times Node), and one module (`ownership/analysis.ts`) took 528 s of that: the search for the `'use native'` directive, the costliest regular expression
of the compiler (176,000 matcher steps), ran 7365 times on a 20 KB file, because every token peek copies the cursor and the copy lost the cache, and a cached `null` read back as `undefined`.
After the fixes (directive cached across copies, cursors share their regular expressions, a `RegExp` of a known pattern allocates nothing, a getter read through `any` costs no allocation,
`push(x)` builds no rest array): 1262 s wall (21 min), 10 times Node. Phases then: emit 580 s (48%, 9x), llvmInferType 306 s, inferType 205 s, parse 96 s (8x), resolveImport 21 s.
The collector marks for 242 s (20%) over 482 collections; the run allocates 772 GB (1103 GB before), about 3 GB per module, which is where the rest goes.
To look at next: what `emit` allocates (`ECMAScriptString.concat` makes 4 allocations per call, `JSObject.set` and `push` still `realloc` on every append; a capacity field in the array and object
layouts would remove that), and the collector (the heap is 9 GB at the end; marking is proportional to what is alive).

## 2026-12-02: the compiler built by itself works (stage 2)

The native compiler (stage 1, Node-built) compiled the driver `tmp-selfhost-drv2/self.tsn` (407 modules, 52 minutes, 14 GB peak). Its IR was linked into an executable, the same
way the CLI links (`TSN_IR_OVERRIDE=<dir> node dist/cli-stage2.js <driver> -c compiler.config.json -t x64 -o stage2`, a local copy of the built CLI that substitutes the IR of each
module before `llc`; not in the repository). That stage-2 compiler compiles `gt`, `sc`, `p1`, `pu`, `mini`, `u1` and `mm` (getters through `any`, text appended to optional
strings, `node:path`, `push` with one and several arguments, generics, maps) to IR equal to Node's after normalising the counters that depend on compile order
(`tmp-selfhost-drv2/compare.py`), in 5 to 8 seconds each. Left: stage 3 (stage 2 compiling the driver) to compare with stage 2, the 16 modules of the `parser.ts` graph and the
modules of the whole compiler whose IR still differs from Node's (see the earlier entry), and the speed of the native compiler (10 times Node).

## 2026-12-02: the bootstrap reaches its fixed point (stage 3 = stage 2)

Stage 2 (the compiler built by the natively compiled compiler) compiled the driver (407 modules, 56 minutes wall, 12 GB peak). Its 407 IR files are byte for byte the ones stage 1 wrote
(`diff -r stage2c-ir stage3-ir`: no difference, nothing normalised). Against Node's IR of the same input: 395 files equal after the normalisation of `compare.py`, 12 differ
(the `Map.get` return type at a few call sites, a boolean conversion in a few modules); these are the same in stage 1, 2 and 3, so they are differences of the Node-built compiler
from the natively built one, not instabilities.

## 2026-12-02 (evening): speed of the native compiler, second pass

Measured with a parse benchmark (`tmp-selfhost-drv2/parsebench.tsn`, 95 KB file `llvm/plugins/ownership/analysis.ts`; Node 0.28 s cold) and `gt.tsn` compiled by the native compiler (Node 0.67 s).
- Every class of the compiler's own source is a plain class: its instances are `JSObject` hash tables and each field read is a lookup by name (`findOwn`, `strcmp`). That, and the allocation it brings, is the gap to Node.
- `StringCursor` now lives in `src/parser/string-cursor.ts` (`'use native'`, **no imports**: a type import there makes the compiler compile the modules that use the class while this one is half done, and their getter calls fail), and `Token` is native too. Parse: 5.2 s (start of the day) -> 1.7 s (`-O`, first-byte test before `strcmp`) -> 0.43 s (native cursor, sticky regexes looked up by identity, no `lines` object per cursor copy, cached plugin list).
- A native class reached only through the field type of another class stays an opaque struct in a module that never imports it (`suffix-plugin.ts` imports `Token` for that reason); a duck-typing read of a method (`typeof x?.getPosition`) cannot work on a native instance.
- `-O` is now `clang -O2` per module. Whole-program LTO (`TSN_LTO=1`) gets the module initialisers in the right order now (priorities renumbered by link rank in `cli.ts`; before, it crashed at start-up), but the LTO build used to miscompile the compiler (type inference of `gt.tsn` failed, 3 modules written instead of 12). Found with `-Wl,-mllvm,-opt-bisect-limit=N` on the kept objects (`TSN_KEEP=1` keeps the build directory): the inliner, into `lookupObjectConstraint`, whose result was typed `never` (`never | undefined`, returned `as never`): after a call of type `never` the optimizer takes the rest as dead. It returns `unknown` now, and the LTO build (`TSN_LTO=1`) gives IR identical to the unoptimised build. It is no faster than `clang -O2` per module (2.5 s for `gt.tsn` either way), so `-O` stays per module (an LTO link takes 50 s).
- `gt.tsn`: Node 0.67 s, native unoptimised 4.1 s, native `clang -O2` per module 2.6 s. The profile is now the collector and zeroing fresh memory (a larger initial heap cuts collections from 25 to 2 and does not make it faster), then `findOwn`. Next: what the run allocates.

## 2026-12-02 (night, branch `shapes`): shapes, inline caches, and where the allocations were

- A plain object is a `PropertyShape` (names in insertion order, shared; a transition tree rooted per prototype) plus its slots. Own
  and inherited reads and writes by a fixed name go through a per-site cache (`JSObject.getCached` / `setCached`, 32 bytes per site,
  invalidated by a prototype epoch). Meant as the base for traits.
- Shapes and caches alone did not move the total. The allocation profile (`mkprof.py`, `allocreport.py`) showed the rest: a string
  literal built a new object at every evaluation (3 allocations and a copy: `kind === 'primitive'` was one of the heaviest lines), and
  `push` reallocated at every call. Literals are now cached per module and text; arrays have a `capacity` (the compiler's inline
  `push` must reset it: forgetting that corrupted the scope stack of the native compiler only).
- `gt.tsn`: 2.8 s -> about 1.8 s native (Node about 0.9 s wall on the same loaded machine). Allocations: 79 M / 6.4 GB -> 27 M / 0.7 GB.
- Pitfalls met: a runtime class named `Shape` clashes with a user's `type Shape` (class names are global); a closure operand in `||`
  boxes, which made `js-object.tsn` compile `value.tsn` in the middle of itself; new `JSObject` methods needed there must be instance
  methods (a static one with class-typed parameters cannot be declared from the class declaration).
- Next: `ECMAScriptString.concat` (19% of the remaining allocations), `push`, the plugin loop of `PluginRegistry.can_walk`,
  `Map.entries`, `StringCursor.freeze`.
- Strings, same night: `a + b` calls `ECMAScriptString.concat2` (no rest array, no second list of parts), `Math.min` / `Math.max` left the
  string runtime (they take a list), a token that does not start at the cursor copies no cursor, whole numbers print without a scratch
  buffer, `can_walk` makes its list at the first match. `gt.tsn`: 1.85 s -> 1.57 s native, Node 0.76 s (about 2x slower); 19 M
  allocations. What is left of the strings is the three blocks of a string (string, `Uint8Array`, bytes): one block would need a layout change.
