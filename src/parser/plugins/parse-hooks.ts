/**
 * An operator's `parse` hook as the fixed-parameter function it is. Declared `(context, ...args)`, the natively compiled
 * compiler packs the operands into one array for it, and the callback's second parameter arrives empty.
 */
export type BinaryParseHook = { parse(context: unknown, first: unknown, second: unknown): unknown };
export type UnaryParseHook = { parse(context: unknown, operand: unknown): unknown };
export type TernaryParseHook = { parse(context: unknown, first: unknown, second: unknown, third: unknown): unknown };

// (functions, not casts in place: the native compiler picks the calling convention from the parameter's declared type)
export const parseUnary = (operator: UnaryParseHook, context: unknown, operand: unknown): unknown => operator.parse(context, operand);
export const parseBinary = (operator: BinaryParseHook, context: unknown, first: unknown, second: unknown): unknown => operator.parse(context, first, second);
export const parseTernary = (operator: TernaryParseHook, context: unknown, first: unknown, second: unknown, third: unknown): unknown => operator.parse(context, first, second, third);
