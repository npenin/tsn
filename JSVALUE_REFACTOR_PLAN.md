# Refactoring plan: the JSValue says what a value is

Status: **decided** (2026-12-02), steps 1 and 2 done, step 3 tried and not committed. Branch: `shapes`. Builds on DYNAMIC_CALL_PLAN.md (two worlds, JSC-like words).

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
- Left for step 3: an object that is no string but sits in a slot typed `string` is tagged too.
- Checked on 237fad0: 1073 tests pass, none fail; the natively built `self.tsn` writes IR equal to Node's for `gt`, `sc`, `p1`,
  `pu`, `mini`, `u1` and `mm`. On 6c2c9e9 the same 150 tests fail with and without step 1 (`-t arm64` is no longer a target),
  and the native build has not been redone there.

## Step 2: done (2026-12-06)

Found with a temporary report in `tagOf` (a `puts` where the header of an untagged pointer is 3), on the tests and on the
natively built compiler. The report is gone again; the header test still covers what it did not reach (it did not compile
the whole compiler natively).

- `Value.rawSlot`, `Value.toSlot`, `AnyMembers.argument` and unboxing into a `JSValue` handed out bare strings.
- A tag is cleared only where a `string` is wanted. Reading a slot as another object type keeps it (`Value.toObject`):
  narrowing may infer the wrong object type (`[key, child]` of `Object.entries`, in `_monomorphize.ts`, comes out as an
  array), and a value boxed again from there could not be given its tag back.
- In an import cycle a module may declare a type parameter of an imported generic as `JSObject*` while the definition takes a
  box (`PhaseHolder.constructor`, `walker`). A `string` cast to `JSObject*` is tagged, which covers strings; the mismatched
  declarations themselves are not fixed.

## Step 3: tried, not committed (2026-12-06)

Done in the working tree (1082 tests pass, the natively built `self.tsn` writes IR equal to Node's for `gt`, `sc`, `p1`, `pu`,
`mini`, `u1` and `mm`): `ECMAScriptString { strLength, buffer }` without header (`string.ts`, `string-emit.ts`, `object-header.ts`),
`equals` / `notEquals` / `isText` without the header test, `tagOf` without header 3, `KeyIndex.isText` (collections) asking the tag,
`Value.toText` and a checked `untagSlot` so a `string` place that holds an object reads as `undefined`, and `string-tags.ts` taking
a method's parameters from the call (a declaration has no `this`).

**It breaks the natively built compiler on the whole compiler** (`self.tsn` as input): `'super.walk' is not defined on
PhaseHolder`, the module fails, 224 files are written instead of 407. Cause: `Map` / `Set` built without a known key type get
kind 2 ("may be text": 109 sites in the compiler, `new Set(list.map(m => m.name))` for `ClassType.ownMethods` among them). Kind 2
told a string from another key by its header. Without it, only a tagged string is text. But a caller that sees `Set<string>`
(the field is typed so) passes the bare pointer, since the declaration it calls is specialized (`Set.has(String*)`) while the
body is generic over raw slots. The bare string is then compared as an object, by address. Node-built code does not show it (the
types are known there, kind is 1); only the inference gaps of the natively compiled compiler do.

Ways out, none done: tag a string argument and untag a string result of the `Map` / `Set` methods at the call (the iteration
paths, `forEach` callbacks and the `keys()` arrays then need the same); or do step 6 (native storage) first, so that a typed
collection and an `any` collection are different things; or give kind 2 collections a typed constructor argument at the 109 sites.

## Pitfalls already met on this branch

- A layout change that misses one emitter can break only the natively compiled compiler while all tests pass (array `capacity` and
  the inline `push`). Always build `tmp-selfhost-drv2/self.tsn` and run it on `tmp-selfhost-drv2/gt.tsn`.
- A closure operand in `||` boxes, which can make a runtime module compile another in the middle of itself.
- Runtime class names are global: a runtime class must not use a name a program could (`Shape`).

## Step 4: done (2026-12-06)

- `ECMAScriptString` is `{ strLength, byteLength, data }` (16 bytes, no `Uint8Array` wrapper). The constructor still takes a
  `Uint8Array` and keeps its `address()` and `length`; `string-emit.ts` and `ecmascript-string-cstring.ts` use the new fields.
- `buffer` stays as a getter (a view made at each call, `Uint8Array.over`, declared in `_types.ts`, `llvm.d.ts`, `uint8array.tsn`);
  code that walks a string should read `data` and `byteLength` (done in `string.ts`, `collections.tsn`, `proxy.tsn`; regexp, json,
  inspect, number-string, node-fs still use the getter).
- Checked: 1083 tests pass, IR of the native compiler equals Node's on 7 programs, native full compile 407 files, no diagnostics.

## Step 5: partly done (2026-12-07)

Done: an array only records what its slots hold (`array-kinds.ts`, `arrayKindsNeeded`) where a slot is not a value that says what it is
itself. Arrays of numbers, plain objects, functions and arrays (of those) carry no code any more, and `stampArray` is not called for them.
Test: `array-slots-self-describing.test.ts`.

Still needed, with what blocks each (tried, reverted):
- **Native integers (8 to 32 bits)** are raw in slots. Boxing them as numbers in `slots.ts` passes the tests, but the natively built compiler
  then fails at its first import (`record.output` reads `undefined`). Native runtime code holds raw integers in slots (hash buckets
  `u32[]` filled by `calloc`, `cachedAnswers`, `SlotTable` casts). An empty slot has to read as 0 too. This is the native / ECMAScript
  split of step 6: do it there.
- **Strings** in a typed `string[]` are stored as bare pointers (the array stores do not go through `toSlot`); only the array code says they
  are strings. Tag them on store (`array-emit.ts` `storeElement`, the inline `push`, `ECMAScriptArray` methods).
- **Booleans** (kind 4) are read from the low word; **`Map` / `Set` / `RegExp`** elements are bare and need `JSNative` on store.
- Functions and arrays keep their header (4/5/8): moving their tag into the pointer is only worth it once headers are not read elsewhere.
- Dropping the codes also drops a check: a typed array seen as `any` refuses a value of another type in `push`; with no code it accepts it.

## Step 6: groundwork done, `Set` as a template not enabled (2026-12-07)

Decision (user, 2026-12-07): clone the runtime `Map`, `Set` and array class per type argument list, as exported `native` generics already
are (`_templates.ts`, `Lend$Vec`); `any` collections keep the `JSValue` version. A typed `Set<string>` then converts at the clone's own
`as JSValue` / `as T` (a string is tagged there by `toSlot`), which ends the kind 2 problem for it.

**Committed, inert while `Set` stays erased** (everything passes, native compile of the compiler works):
- `templateOf(name)` (`runtime-classes.ts`): `Set$String` is a `Set`; `boxTagOfStruct` and `hiddenConstructorArgumentsOf` look a clone up by it.
- A clone's `ClassType` has `templateName` and `cloneTypeArgs` (`class.ts`, from `monomorphicOrigin`). Not `appliedTypeArgs`: that
  field marks a specialization, and setting it on clones changed what the compiler did elsewhere.
- Collection-specific code reads the template name: `Array.from`, `for..of`, spread, `new Set(set)`, string usage (`call.ts`,
  `for-statement.ts`, `new.ts`, `instantiate.ts`, `_implicit-casts.ts`, `string-usage.ts`); the hidden constructor arguments use
  `cloneTypeArgs` (`instantiate-emit.ts`).
- `_monomorphize.ts`: a typeRef whose base is a class type is rewritten too (`Set<T>` inside the clone); a runtime collection keeps its
  erased class next to its clones (`keepsErased`). `_generic-calls.ts`: `new Set()` with nothing to infer from is built erased, not an
  error. `_implicit-casts.ts`: `new Set()` where the place holds `Set<string>` (a clone) constructs that clone.
- `as-operator-emit.ts`: a number or boolean `as JSValue` is `toSlot`, `slot as T` is `fromSlot`; a `Value*` and a `JSValue` convert by
  bitcast (keeps `null`). `call-emit.ts`: a `null` literal handed to a `Value*` parameter is boxed.

**To switch it on** (these three edits; with them all 1084 tests pass, 0 fail):
1. `extensions/llvm.ts`: `registerImplicitImport({ name: 'Set', from: runtimeSource('collections.tsn'), when: 'used' });`
2. `collections.tsn`: `export native class Set<T>` (a written `native` makes it a template), `export class KeyIndex`, and
   `values(): T[]` with `result.push(this.slots[i] as T)`.
3. Nothing else.

**Why it is off:** the natively built compiler does not compile itself with it. A quicker reproduction than `self.tsn` (~2 min): a program
that only imports `createLLVMExtension` from `src/extensions/llvm.js`, built with the `Set` edits on. Found so far, all in modules of
import cycles:
- fixed: `BinaryExpression<X>` whose class is only reached by module path left `right: T` unsubstituted (`member.ts`, `findMemberQuietly`);
- fixed: a clone's imports (`KeyIndex`) were bound only in the first inference of a module; a module of a cycle is inferred again
  (`Monomorphizer.relink`, and `link` binds even when the module has no import list yet);
- open: `collections.tsn:380` in a clone, "could not determine type of length on native" (`values as ptr as JSValue[]`);
- open: `javascript/type-printer.ts:69`, "Unable to infer return type" of `toString` on a union with a type parameter;
- open: `javascript/modules.ts:24`, "Unable to determine function type for call to ECMAScriptArray.some".
These modules compile when `Set` is erased. More may follow once these three are gone. `Map` and the array class come after `Set`.
