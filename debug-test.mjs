import { BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension } from './dist/extensions/index.js';
import { Compiler, CompilationTarget, ExtensionLoader } from './dist/compiler/index.js';
import { compileToLLVM } from './dist/shared/compile-to-llvm.js';
import { Parser } from './dist/parser/parser.js';

const loader = new ExtensionLoader(new Parser({
    target: CompilationTarget.LLVM_IR,
    optimize: false,
    debug: false,
    isScript: true
}));
for (const ext of [BaseExtension, MathExtension, LogicExtension, CoreStatementsExtension, TypeScriptExtension, LLVMExtension]) {
    loader.registerExtension(ext);
}

const compiler = new Compiler(loader.parser.options, loader);
const result = compileToLLVM(compiler, `
    let sum = 0;
    for (let i = 0; i < 5; i = i + 1) {
        sum = sum + i;
    }
    return sum;
`, { failOnError: true });
console.log('success:', result.success);
console.log('error count:', result.errors.length);
console.log('errors:', JSON.stringify(result.errors));
if (result.output) console.log('output:', result.output.substring(0, 300));
else console.log('no output');
