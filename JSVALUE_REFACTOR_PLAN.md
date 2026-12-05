# Refactoring plan: the JSValue says what a value is

Status: **decided** (2026-12-02), step 1 done. Branch: `shapes`. Builds on DYNAMIC_CALL_PLAN.md (two worlds, JSC-like words).

## Decisions

- Two kinds of slot. **Native** slots hold the plain typed value (no tag, no header, no check). **ECMAScript** slots are `JSValue`,
  always. Crossing between them is one explicit conversion (`JSNative`).
- The kind of a value is carried by the `JSValue`, not by a field hard coded in the object (`ECMAScriptString` becomes a plain class).
- `JSValue` stays one 64-bit word and never allocates: the kind of a pointer sits in its low 4 bits (allocations are 16-byte aligned;
  the collector recognizes interior pointers, `ALL_INTERIOR_POINTERS`).
- Value-level kinds are the ECMAScript runtime's own, not user types: string, symbol, bigint, object, plus function, array and
  `JSNative` (7 of about 15). `Map`, `Set`, `RegExp` move under `JSNative`, which records which one. User classes and literals are
  "object": shape and prototype say the rest.
- Traits (to be designed): a trait implementation lives outside the type; the runtime picks it by kind
  (`traits[kind] -> typeof, truthy, equals, toString, get, set`). Shapes play that role one level below, for objects.

Unchanged words: `0` undefined, `2` null, `6` / `7` false / true, top 16 bits >= 2 a number (double + 2^49).

## Why more than boxing changes

Today a string or object goes into a slot (generic `T`, collection entry, property) as its bare pointer, and `boxValue`
(`llvm/value-emit.ts`) reinterprets a slot as a value with no static type. Only the header saves it. A string in a slot must
therefore be a tagged `JSValue`.

## Steps (each: tests, native driver build, compare its IR; commit)

1. **Tag strings, keep the header.** Tag in `llvm/plugins/slots.ts` (`toSlot`), `value-emit.ts` (`boxValue`), `value.tsn`
   (`fromPointer` for tag 3); untag in `fromSlot`, `unboxValue`, `toPointer`, `rawSlot`, `toSlot`; `tagOf` reads the tag first.
   Null / undefined strings stay the null word (tag only a non-null pointer; untag by clearing bit 0, harmless for objects).
2. **Find the leaks.** `tagOf` reports every untagged pointer whose header is 3. Audit casts through `ptr` in the runtime
   (`collections.tsn`, `json.tsn`, `inspect.tsn`, `any-members.tsn`, `object-runtime.tsn`, `node-*.tsn`); `--check-values` helps.
   Also compiler-made values: string literal cache (`string-emit.ts`), array element kinds (`array-kinds.ts`).
3. **Remove the string header.** `ECMAScriptString { strLength, buffer }`. Replace the header tests in `string.ts`
   (`equals`, `isText`, `notEquals`): slots typed `string` that hold other objects (a node's `type`) must be typed honestly.
4. **Drop the `Uint8Array` wrapper** inside strings: `{ strLength, byteLength, data }`. Layout is hard coded in `string-emit.ts`
   and `operators/ecmascript-string-cstring.ts`.
5. **Strict ECMAScript slots**: arrays and functions get their tags; `stampArray` / element `kind` codes go away for ECMAScript arrays.
6. **Native storage**: native generics and collections get typed slots of their own, apart from `JSValue`.
7. **Traits**: replace the `if (tag === ..)` chains of `value.tsn` by one dispatch per kind.

## Step 1: done (2026-12-05)

- The listed helpers were not enough: `llvm-lower` removes `x as string`, and a ternary may yield a box where a string is
  expected, with no instruction in either case. `llvm/string-tags.ts` converts wherever a slot or a `Value*` meets a typed
  string.
- Left for step 2: `Value.rawSlot` / `Value.toSlot` still hand out the bare pointer, and a string that goes through `ptr` into
  a slot stays untagged. The header covers both.
- Left for step 3: an object that is no string but sits in a slot typed `string` is tagged too.
- Checked on 237fad0: 1073 tests pass, none fail; the natively built `self.tsn` writes IR equal to Node's for `gt`, `sc`, `p1`,
  `pu`, `mini`, `u1` and `mm`. On 6c2c9e9 the same 150 tests fail with and without step 1 (`-t arm64` is no longer a target),
  and the native build has not been redone there.

## Pitfalls already met on this branch

- A layout change that misses one emitter can break only the natively compiled compiler while all tests pass (array `capacity` and
  the inline `push`). Always build `tmp-selfhost-drv2/self.tsn` and run it on `tmp-selfhost-drv2/gt.tsn`.
- A closure operand in `||` boxes, which can make a runtime module compile another in the middle of itself.
- Runtime class names are global: a runtime class must not use a name a program could (`Shape`).
