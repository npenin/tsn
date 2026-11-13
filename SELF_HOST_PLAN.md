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
- Gotcha: modules are emitted in import order; a module using `ECMAScriptString` must import
  `uint8array` before `string` (the auto-injected import comes too late for ordering).
- Known: u32 vs `number` operands give "AmbiguousOverloadError" (e.g. `i < arr.length`); fix by
  cast today, better by a tie-break rule in `findOverload` later.
