/**
 * Base expression plugins.
 * 
 * Usage:
 * ```typescript
 * import { BaseExpressionPlugins } from 'compiler/base';
 * ```
 */


// Import all plugins

// Re-export for direct access
export { InfixPlugin } from './infix-plugin.js';
export { PrefixPlugin } from './prefix-plugin.js';
export { SuffixPlugin } from './suffix-plugin.js';
export { Int32Plugin } from './number-plugin.js';
export { ParenthesisPlugin } from './parenthesis-plugin.js';
export { TernaryPlugin } from './ternary-plugin.js';
export { DelimitedPlugin } from './delimited-plugin.js';
export { AsOperatorPlugin } from './as-operator-plugin.js';
export { MemberPlugin } from './member-plugin.js';
export { IndexerPlugin } from './indexer-plugin.js';
export { NewPlugin } from './new-plugin.js';
export { NonNullAssertionPlugin } from './non-null-assertion-plugin.js';
export { DynamicImportPlugin } from './dynamic-import-plugin.js';
// export { TypeUnionPlugin } from './type/union-plugin.js';
export { ArrayTypePlugin } from './type/array-plugin.js';
export { NewArrayPlugin, NewObjectPlugin } from './json-plugin.js';
