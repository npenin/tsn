/**
 * Operator plugins index
 * Re-exports all individual operator plugins (all extend InfixPlugin)
 */

// export
// {
//     InfixOperatorPlugin,
//     PrefixOperatorPlugin,
//     SuffixOperatorPlugin
// } from './operator-base.js';

// Arithmetic operators
// export { AdditionOperatorPlugin } from './addition.js';
// export { SubtractionOperatorPlugin } from './subtraction.js';
// export { MultiplicationOperatorPlugin } from './multiplication.js';
// export { DivisionOperatorPlugin } from './division.js';
// export { ModuloOperatorPlugin } from './modulo.js';
// export { AssignmentOperatorPlugin } from './assignment.js';

// // Comparison operators
// export { EqualOperatorPlugin } from './equal.js';
// export { NotEqualOperatorPlugin } from './not-equal.js';
// export { StrictEqualParserPlugin } from './strict-equal.js';
// export { StrictNotEqualOperatorPlugin } from './strict-not-equal.js';
// export { LessThanOperatorPlugin } from './less-than.js';
// export { GreaterThanOperatorPlugin } from './greater-than.js';
// export { LessThanOrEqualOperatorPlugin } from './less-than-or-equal.js';
// export { GreaterThanOrEqualOperatorPlugin } from './greater-than-or-equal.js';
// export { InstanceofOperatorPlugin } from './instanceof.js';

// // Logical operators
// export { LogicalAndOperatorPlugin } from './logical-and.js';
// export { LogicalOrOperatorPlugin } from './logical-or.js';
// export { CoalescingOperatorPlugin } from './coalescing.js';

// // Bitwise operators
// export { BitwiseAndOperatorPlugin } from './bitwise-and.js';
// export { BitwiseOrOperatorPlugin } from './bitwise-or.js';
// export { BitwiseXorOperatorPlugin } from './bitwise-xor.js';
// export { BitwiseNotOperatorPlugin } from './bitwise-not.js';

// // Unary operators
// export { LogicalNotOperatorPlugin } from './logical-not.js';
// export { UnaryMinusOperatorPlugin } from './unary-minus.js';
// export { UnaryPlusOperatorPlugin } from './unary-plus.js';
// export { PreIncrementOperatorPlugin, PostIncrementOperatorPlugin } from './increment.js';
// export { PreDecrementOperatorPlugin, PostDecrementOperatorPlugin } from './decrement.js';
export { TypeofOperatorPlugin } from '../ecmascript/typeof-operator.js';
export { VoidOperatorPlugin } from '../ecmascript/void-operator.js';
export { DeleteOperatorPlugin } from '../ecmascript/delete-operator.js';
// export { OptionalChainingPlugin } from '../ecmascript/optional-chaining.js';

// Imports for registration
// import { AdditionOperatorPlugin } from './addition.js';
// import { SubtractionOperatorPlugin } from './subtraction.js';
// import { MultiplicationOperatorPlugin } from './multiplication.js';
// import { DivisionOperatorPlugin } from './division.js';
// import { ModuloOperatorPlugin } from './modulo.js';
// import { AssignmentOperatorPlugin } from './assignment.js';
// import { EqualOperatorPlugin } from './equal.js';
// import { NotEqualOperatorPlugin } from './not-equal.js';
// import { StrictEqualParserPlugin } from './strict-equal.js';
// import { StrictNotEqualOperatorPlugin } from './strict-not-equal.js';
// import { LessThanOperatorPlugin } from './less-than.js';
// import { GreaterThanOperatorPlugin } from './greater-than.js';
// import { LessThanOrEqualOperatorPlugin } from './less-than-or-equal.js';
// import { GreaterThanOrEqualOperatorPlugin } from './greater-than-or-equal.js';
// import { InstanceofOperatorPlugin } from './instanceof.js';
// import { LogicalAndOperatorPlugin } from './logical-and.js';
// import { LogicalOrOperatorPlugin } from './logical-or.js';
// import { CoalescingOperatorPlugin } from './coalescing.js';
// import { BitwiseAndOperatorPlugin } from './bitwise-and.js';
// import { BitwiseOrOperatorPlugin } from './bitwise-or.js';
// import { BitwiseXorOperatorPlugin } from './bitwise-xor.js';

// /**
//  * List of all builtin binary operators (ordered by precedence/matching priority)
//  */
// export const BuiltinBinaryOperators = [
//     // Arithmetic (highest precedence first)
//     new MultiplicationOperatorPlugin(),
//     new DivisionOperatorPlugin(),
//     new ModuloOperatorPlugin(),
//     new AdditionOperatorPlugin(),
//     new SubtractionOperatorPlugin(),

//     // Comparison (multi-char operators before single-char)
//     new LessThanOrEqualOperatorPlugin(),
//     new GreaterThanOrEqualOperatorPlugin(),
//     new StrictEqualParserPlugin(),
//     new StrictNotEqualOperatorPlugin(),
//     new InstanceofOperatorPlugin(),
//     new LessThanOperatorPlugin(),
//     new GreaterThanOperatorPlugin(),
//     new EqualOperatorPlugin(),
//     new NotEqualOperatorPlugin(),

//     // Bitwise (multi-char before single-char)
//     new BitwiseAndOperatorPlugin(),
//     new BitwiseOrOperatorPlugin(),
//     new BitwiseXorOperatorPlugin(),

//     // Logical (multi-char)
//     new LogicalAndOperatorPlugin(),
//     new LogicalOrOperatorPlugin(),
//     new CoalescingOperatorPlugin(),

//     // Assignment (lowest precedence)
//     new AssignmentOperatorPlugin(),
// ];
