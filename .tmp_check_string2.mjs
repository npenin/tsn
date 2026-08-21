import fs from 'node:fs';
import { Compiler, CompilationTarget, ExtensionLoader } from './dist/compiler/index.js';
import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from './dist/extensions/index.js';
import { Parser } from './dist/parser/parser.js';

const loader = new ExtensionLoader(new Parser());
for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension]) {
  loader.registerExtension(ext);
}

const compiler = new Compiler({ target: CompilationTarget.LLVM_IR }, loader, loader.parser);
const src = fs.readFileSync('./src/compiler/plugins/ecmascript-base/string.ts', 'utf8');
const r = compiler.compile(src, process.cwd());
console.log(JSON.stringify({ success: r.success, errors: r.errors.length, hasOutput: !!r.output }, null, 2));
