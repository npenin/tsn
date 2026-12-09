/**
 * The symbols defined outside the program (a `native function` without a body, a `lib:` import). A function passed to
 * one of them is given as a C function pointer, not as a closure.
 */
export const foreignFunctions = new Set<string>();
