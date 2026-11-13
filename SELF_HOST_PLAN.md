# Plan: compile the compiler with itself (to LLVM)

Branch: `self-host-llvm` (from `move-narrowing-to-types`). Written 2026-11-12.

## Where we start (measured, not guessed)
- Compiler is ~35k lines of TS. Uses classes, generics, closures, Map/Set/WeakMap,
  arrays, object literals, template strings, regex, getters, async, exceptions, `node:*`.
- Backend today only knows native types (`i32`, `u8`, `ptr`) + `ECMAScriptString`.
- Probes that fail now:
  - `src/llvm-adapter/ssa.ts` (11 lines): `(id++).toString()` -> type inference crash (call.ts).
  - `function f(): number {...}` -> `renderType` crash: `number` has no LLVM lowering.
  - `src/parser/types.ts`, `plugin-registry.ts`: parse errors (object key `[..]`, mode stack).

## Honest scope
Full self-host = write a JS-ish runtime in LLVM. Too big for one step. Do it as a ladder.
Each rung = one small compiled program + one test. Never skip a rung.

## Ladder
0. Baseline: build clean, 249 tests pass. (done)
1. `number` -> `double`. Lower, arithmetic, compare, `++`, `+=`, number->string. Fix `(expr).method()` source type.
2. Core value types: `boolean`, `string` ops used by compiler (`slice`, `indexOf`, `+`, template literals), `null/undefined`, unions.
3. Memory: arrays `T[]` (push/index/length/iterate), `Map`, `Set`. Written in `.tsn` runtime like `ECMAScriptString`. Never free (leak) first; GC later.
4. Classes: getters/setters (known gap), static, inheritance, virtual dispatch, generics (monomorphize).
5. Functions: closures/lambdas (env struct), rest/spread, default params, callbacks.
6. Object literals + interfaces (structural -> struct or hash map), destructuring.
7. Errors: `throw`/`try` (setjmp style or result-return), `async` (drop: compiler core is sync except file IO).
8. Host IO: `node:fs`, `node:path`, `process.argv` via libc shims (`std:node-shim`).
9. Compile leaf modules first: ssa.ts -> parser/types.ts -> token.ts -> registry -> operator-registry -> parser -> inferType -> emit -> serializer -> cli.
10. Stage-2 bootstrap: compiled compiler compiles hello-world; then compiles itself; compare IR of stage2 vs stage3.

## Per-rung rule
Add failing probe in `src/test/selfhost/`, fix compiler, keep 249 tests green, run `pnpm build` with zero `error TS`.

## Risks
- Parser gaps on real compiler source (computed keys, complex generics, `as const`, overload signatures).
- Dynamic-typing use in compiler (`any`, `in` checks, WeakMap keyed by object) needs runtime tags.
- Dependency on Node API surface; shim list must stay small.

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
