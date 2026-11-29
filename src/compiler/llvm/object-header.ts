/**
 * Every ECMAScript object starts with a `u32` saying what it is (DYNAMIC_CALL_PLAN.md). The runtime classes set theirs in
 * their constructors; the compiler sets the ones of the objects it builds itself. Native objects (`Map`, `Set`, other
 * `'use native'` classes) have none.
 */
export const stringHeader = 3;
export const closureHeader = 5;
export const arrayHeader = 8;
