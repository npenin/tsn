# Creating a Custom Code Generator

This guide shows how to create a new code generator for a different compilation target (e.g., WebAssembly, native X64, etc.) using the plugin architecture.

## Architecture Overview

The compiler has three layers:

1. **Compiler Core** (generator-agnostic)
   - Parser
   - Semantic analysis
   - Type system
   - CodeGenerator plugin interface

2. **Code Generators** (pluggable implementations)
   - Implement the `CodeGenerator` interface
   - Provide a `CodeGenContext` implementation
   - Register target-specific statement/operator plugins (optional)

3. **Plugins** (generator-specific)
   - Statement plugins (if, while, for, function declarations, etc.)
   - Operator plugins (arithmetic, comparison, etc.)
   - Can be generator-specific or reusable

## Step-by-Step: Creating a WebAssembly Generator

### 1. Create the Directory Structure

```bash
mkdir -p src/compiler/codegen/wasm/plugins
cd src/compiler/codegen/wasm
```

### 2. Create the Context Implementation

**wasm-context.ts**

```typescript
import { CodeGenContextImpl, type Compiler } from '../../compiler.js';
import type { CodeGenContext } from '../../extensions.js';
import type { CompilerType, VariableInfo, Statement } from '../../types.js';
import { CompilationTarget } from '../../types.js';
import type { Parser } from '../../../parser/parser.js';
import type { Expressions } from '../../../parser/expressions/expression.js';

// WebAssembly-specific IR structures
export interface WasmInstruction {
    text: string;
    type?: string;
}

export interface WasmBlock {
    instructions: WasmInstruction[];
    emit(instr: WasmInstruction): void;
}

/**
 * WebAssembly code generation context.
 */
export class WasmCodeGenContextImpl 
    extends CodeGenContextImpl<WasmBlock, WasmInstruction, VariableInfo & { wasmType?: string }>
    implements CodeGenContext<WasmBlock, WasmInstruction, VariableInfo>
{
    target = CompilationTarget.Web;
    private module: WasmModule;
    private localCounter = 0;

    constructor(
        parser: Parser<Compiler>,
        module: WasmModule
    ) {
        super(parser.compiler?.options || {
            debug: false,
            target: CompilationTarget.Web
        }, parser);
        this.module = module;
        this.currentBlock = module.createBlock();
    }

    emit(instruction: WasmInstruction): void {
        this.currentBlock!.emit(instruction);
    }

    nextSSA(): string {
        return `$local.${this.localCounter++}`;
    }

    getTargetType(type: CompilerType): string {
        // Map compiler types to WAT types
        const llvmType = type.llvmType;
        if (!llvmType) return 'i32'; // default

        // Simple mapping (extend as needed)
        if (llvmType.includes('i32')) return 'i32';
        if (llvmType.includes('i64')) return 'i64';
        if (llvmType.includes('f32')) return 'f32';
        if (llvmType.includes('f64')) return 'f64';
        
        return 'i32'; // fallback
    }

    emitExpression(expression: Expressions): string | undefined | void {
        return this.parser.compiler!.emitExpression(expression, this);
    }

    emitStatement(statement: Statement): void {
        this.parser.compiler!.emitStatement(statement, this);
    }
}

// Minimal WasmModule and WasmBlock implementations
export class WasmBlock {
    instructions: WasmInstruction[] = [];

    emit(instruction: WasmInstruction): void {
        this.instructions.push(instruction);
    }

    toString(): string {
        return this.instructions.map(i => i.text).join('\n');
    }
}

export class WasmModule {
    blocks: WasmBlock[] = [];

    createBlock(): WasmBlock {
        const block = new WasmBlock();
        this.blocks.push(block);
        return block;
    }

    toString(): string {
        return `(module
  (func $main
    ${this.blocks.map(b => b.toString()).join('\n    ')}
  )
)`;
    }
}
```

### 3. Create the Generator

**wasm-generator.ts**

```typescript
import type { CodeGenerator, ExtensionMetadata, CodeGenContext } from '../../extensions.js';
import type { Program } from '../../types.js';
import { CompilationTarget } from '../../types.js';
import type { Compiler } from '../../compiler.js';
import { WasmCodeGenContextImpl, WasmModule } from './wasm-context.js';
import { nextSSA, resetSSA } from '../../../llvm-adapter/ssa.js';

export class WasmCodeGenerator implements CodeGenerator {
    readonly metadata: ExtensionMetadata = {
        name: 'wasm-generator',
        version: '1.0.0',
        description: 'WebAssembly code generator for browser/web runtime',
        author: 'Compiler Team'
    };

    readonly supportedTargets = [CompilationTarget.Web];

    createContext(compiler: Compiler): CodeGenContext {
        return new WasmCodeGenContextImpl(compiler.parser, new WasmModule());
    }

    generate(program: Program, context: CodeGenContext): string {
        resetSSA();
        const wasmContext = context as WasmCodeGenContextImpl;

        // Emit module preamble
        const module = new WasmModule();
        context.currentBlock = module.createBlock();

        // Enter main scope
        context.enterScope();

        // Process all statements
        for (const statement of program.statements) {
            context.emitStatement(statement);
        }

        context.exitScope();

        // Generate WAT output
        return module.toString();
    }
}
```

### 4. Create Generator-Specific Statement Plugins (Optional)

**plugins/if-statement.ts**

```typescript
import type { Statement } from '../../../types.js';
import type { IfStatement } from '../../../types.js';
import type { Parser } from '../../../../parser/parser.js';
import type { StringCursor } from '../../../../parser/parser.js';

export class WasmIfStatementPlugin {
    constructor(public parser: Parser) {}

    parse(source: StringCursor): IfStatement | undefined {
        if (!source.peekWord('if')) return undefined;
        source.readWord('if');
        source.skipWhitespace();

        // Parse condition, then branch, else branch...
        // Similar to LLVM plugin but emitting WAT instructions

        return {
            statementKind: 'if',
            condition: this.parser.parseExpression(source)!,
            thenBranch: this.parser.parseStatement(source)!,
            elseBranch: undefined
        };
    }

    canEmit(statement: Statement): boolean {
        return statement.statementKind === 'if';
    }

    emit(statement: IfStatement, context: any): void {
        // Emit WebAssembly if-then-else
        const condValue = context.emitExpression(statement.condition);
        context.emit({ text: `if (result i32)` });
        context.emitStatement(statement.thenBranch);
        if (statement.elseBranch) {
            context.emit({ text: `else` });
            context.emitStatement(statement.elseBranch);
        }
        context.emit({ text: `end` });
    }
}
```

### 5. Register the Generator

**src/main.ts**

```typescript
import { WasmCodeGenerator } from './compiler/codegen/wasm/wasm-generator.js';

function selectGenerator(target: CompilationTarget): void {
    switch (target) {
        case CompilationTarget.LLVM_IR:
            registerCodeGenerator(new LLVMCodeGenerator());
            break;
        case CompilationTarget.Web:
            registerCodeGenerator(new WasmCodeGenerator());
            break;
        // case CompilationTarget.X64:
        //     registerCodeGenerator(new X64CodeGenerator());
        //     break;
    }
}

// In main compilation flow:
const target = parseArgs(args).target;
selectGenerator(target);
const compiler = new Compiler({ target });
const result = compiler.compile(source);
```

### 6. Update Exports

**src/compiler/codegen/index.ts**

```typescript
export * from './llvm-generator.js';
export * from './wasm-generator.js'; // Add this
// export other generators as they're created
```

## Testing Your Generator

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { Compiler } from '../src/compiler/compiler.js';
import { CompilationTarget } from '../src/compiler/types.js';
import { WasmCodeGenerator } from '../src/compiler/codegen/wasm/wasm-generator.js';
import { registerCodeGenerator } from '../src/compiler/compiler.js';

describe('WebAssembly Generator', () => {
    it('should generate valid WAT output', () => {
        registerCodeGenerator(new WasmCodeGenerator());
        const compiler = new Compiler({ target: CompilationTarget.Web });

        const source = `
            let x = 5;
            let y = 10;
            x + y
        `;

        const result = compiler.compile(source);
        assert(result.success);
        assert(result.output?.includes('module'));
        assert(result.output?.includes('func'));
    });
});
```

## Key Design Principles

1. **Context Encapsulation**
   - Each generator has its own context implementation
   - Context knows how to emit instructions for its target
   - No shared state between generators

2. **Type Mapping**
   - `getTargetType()` maps `CompilerType` to target representation
   - For WebAssembly: i32, i64, f32, f64
   - For X64: 8-bit, 16-bit, 32-bit, 64-bit registers

3. **Optional Plugins**
   - Generators can reuse existing statement plugins
   - Or provide generator-specific implementations
   - Plugins are registered when generator is loaded

4. **Clean Separation**
   - Generator code doesn't touch parser or semantic analysis
   - Parser doesn't know about code generation
   - Semantic analyzers work with all generators

## Common Patterns

### Mapping Types
```typescript
getTargetType(type: CompilerType): string {
    const llvmType = type.llvmType;
    // Map LLVM types to target representation
    // This is how different generators handle the same CompilerType
}
```

### Emitting Instructions
```typescript
emit(instr: TInstruction): void {
    this.currentBlock!.emit(instr);
}
```

### Managing Scope
```typescript
context.enterScope();
// ... process statements ...
context.exitScope();
```

### Looking Up Variables
```typescript
const variable = context.lookupVariable(name);
if (variable) {
    const type = variable.type;
    const targetType = context.getTargetType(type);
    // ... use for code generation ...
}
```

## Extending Existing Generators

To add support for a new statement type in an existing generator:

1. Create a plugin implementing the `StatementPlugin` interface
2. Register it with the generator
3. Implement `canEmit()` to check statement kind
4. Implement `emit()` to generate target code

```typescript
export class MyCustomStatementPlugin implements StatementPlugin {
    canEmit(statement: Statement): boolean {
        return statement.statementKind === 'my-custom-statement';
    }

    emit(statement: Statement, context: CodeGenContext): void {
        // Generate code for target
    }
}
```

## See Also

- [Generator Architecture](./generator-architecture.md) - High-level overview
- [Compiler Project Summary](./PROJECT_SUMMARY.md) - Full project documentation
- `src/compiler/codegen/llvm-generator.ts` - Reference LLVM implementation
- `src/compiler/plugins/statements/` - Example statement plugins

