# NaN boxing for every ECMAScript value

Status: **decided** (2026-11-29). Done: `number` and `boolean` are boxed in every slot (step 1). Pointers are not: see step 1.

> All ecmascript types should use nan boxing, including functions.
> Box them too [typed locals, direct calls, class fields], but operations on native types should be unboxed.

## The rule

Every ECMAScript value (`number`, `boolean`, `string`, object, array, function, `null`, `undefined`) is a NaN-boxed
`Value` (the encoding of `value.tsn`) wherever it is held or passed: locals, parameters, results, fields, captures,
elements. A static type says how to operate on it, not how it is stored.

Operations work on unboxed machine values: `a + b` on two `number`s unboxes both, adds doubles, boxes the result;
a method call on a `string` unboxes the pointer. Boxes that cancel out are left to LLVM to remove.

Native types (`i32`, `u32`, `u8`, `ptr`, fields of `'use native'` classes, raw `ptr[]`) stay raw. They are not
ECMAScript types.

## Why

Today a slot is 8 raw bytes whose meaning depends on a static type, and each container carries its own side channel to
recover it: array element kinds, Map/Set shapes, closure return kinds. Where a side channel is missing, values are
wrong or the program crashes:

| Code | Result today |
|---|---|
| `function call(f: any) { const r: any = f(2); }` | compile error |
| `o.g(7)` where `o: any` and `g: (s: string) => ..` | segmentation fault |
| `map`, `forEach`, `filter`, `sort` on an array held as `any` | thrown "not supported" |
| `[1, "a"]`, then read element 0 | wrong value |
| `Map<string, number \| undefined>` holding `undefined` | prints `0` |

## Where values are boxed

| Place | Today | After |
|---|---|---|
| Plain object properties, `any` / `unknown` | boxed | unchanged |
| Closure arguments and results | raw slots | boxed: one entry `fn(env, Value..)` returning `Value` |
| Captured variables | raw slots | boxed |
| Array and tuple elements | raw slots + kind in the header | boxed |
| `Map` / `Set` keys and values | raw slots + shape fields | boxed |
| Typed locals, parameters and results of direct calls, class fields | raw | boxed |

Functions: the closure entry takes boxes, so a caller needs no knowledge of the callee's types. The entry unboxes each
argument to the declared type and boxes the result. No second entry is needed.

An all-zero box is `undefined`, so a missing argument or an unset element already reads correctly.

## What goes away

`array-kinds.ts`, `Value.stampArray` and the `kind` field of arrays, the `keyShape` / `valueShape` / `shape` fields,
`slotFor` in `any-members.tsn`, `returnKindOf` and `Value.fromDynamic`, `Value.rawSlot`, `emitAnyFunctionCall`.

## Wrong argument type

A typed function reached through `any` may receive another type. It throws a `TypeError`; it cannot run with a value
of a representation it was not compiled for.

## Cost, not measured

- Every operation unboxes and reboxes unless LLVM removes the pair. Link-time optimisation (`-O`) inlines `Value`; without it,
  each is a function call.
- Time and binary size need measuring on the self-hosted compiler after each step.
- Sort, search and equality on arrays compare boxes: strings must compare by content, `NaN` and `-0` need care.

## Steps

Each ends with the full test suite passing.

1. **Slots**, one kind of value at a time: numbers (done: integer arithmetic in `slots.ts`, no runtime call), then
   booleans (done), then pointers. **Blocked:** a native `ptr` and a generic `T` slot are both `i8*` after lowering, and
   `x as ptr` emits no conversion, so `toSlot` cannot tell where a box is wanted from where the address is wanted
   (`free`, C calls, identity). An attempt that tagged every object pointer in `toSlot` and masked it back in an IR pass
   worked for arrays, strings and objects but crashed printing a `Map`. Lowering has to tell the two apart first.
   One conversion point serves closure arguments and results, captures, array and tuple elements, `Map` / `Set` and
   generic `T`: `toSlot` / `fromSlot` (`llvm/plugins/slots.ts`). Each kind of value changes there for all of them at
   once. Runtime `.tsn` code that reads a slot by casting it from a raw `ptr[]` must be found and fixed.
2. Delete the side channels listed above. Calling an `any` value becomes legal; callbacks work on `any` arrays.
3. Parameters, results and locals of ECMAScript types lower to `Value`.
4. Class fields.
5. Measure, then remove the box / unbox pairs LLVM leaves behind where it matters.
