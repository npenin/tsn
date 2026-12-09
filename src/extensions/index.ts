/**
 * Extension index - exports all compiler extensions.
 * 
 * Extensions are modular plugin bundles that can be loaded independently.
 * The compiler starts with NO plugins registered by default.
 */

export { BaseExtension } from './base.js';
export { MathExtension } from './math.js';
export { LogicExtension } from './logic.js';
export { CoreStatementsExtension } from './core-statements.js';
export { TypeScriptExtension } from './typescript.js';
export { createLLVMExtension, LLVMExtension } from './llvm.js';
export { JavaScriptExtension } from './javascript.js';
export type { ExtensionPreset } from './presets.js';
export { NativeClassExtension } from './native-class.js';
