# Generator Plugin Architecture

## Overview

The compiler is completely **generator-agnostic**. Code generation is implemented through a pluggable extension system where each target backend (LLVM, WebAssembly, X64, etc.) is a self-contained generator plugin.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Compiler Core                        │
│  - Parser (expression parsing)                          │
│  - Semantic Analysis Framework                          │
│  - Statement/Expression AST Node Definitions            │
│  - CodeGenerator Plugin Interface                       │
└──────────────────────────┬──────────────────────────────┘
                           │
                  ┌────────┴────────┐
                  │                 │
         ┌────────▼────────┐  ┌────▼─────────────┐
         │  LLVM Generator │  │  WebAssembly     │
         │  Extension      │  │  Generator       │
         │                 │  │  Extension       │
         │ - LLVMCodeGen   │  │ - WasmCodeGen    │
         │ - Statement     │  │ - Plugins        │
         │   Plugins       │  │ - Type Mapping   │
         │ - Operators     │  │                  │
         │ - Analyzers     │  │ (future)         │
         └─────────────────┘  └──────────────────┘
```

## Key Concepts

### 1. CodeGenerator Interface

All generators implement the `CodeGenerator` interface:

```typescript
export interface CodeGenerator {
    // Create a context for this generator
    createContext(compiler: Compiler): CodeGenContext;
    
    // Metadata about the generator
    readonly metadata: ExtensionMetadata;
    readonly supportedTargets: CompilationTarget[];
    
    // Generate code for a program
    generate(program: Program, context: CodeGenContext): string;
    
    // Optional hooks for expressions/statements
    emitExpression?(expr: Expressions, ctx: CodeGenContext): string | undefined;
    emitStatement?(stmt: Statement, ctx: CodeGenContext): void;
}
```

### 2. CodeGenContext Interface

Generators provide a context that implements `CodeGenContext`:

```typescript
export interface CodeGenContext<IRBlock = unknown, TInstruction = unknown, TVariableInfo = VariableInfo>
    extends ISemanticContext<TVariableInfo>
{
    readonly target: CompilationTarget;
    readonly options: CompilationOptions;
    readonly parser: Parser<Compiler>;
    
    currentBlock: IRBlock | null;
    
    /**
     * Emit an instruction. The type depends on the generator.
     * - LLVM: string (LLVM IR instruction text)
     * - WebAssembly: WasmInstruction
     * - X64: AsmInstruction
     */
    emit(instruction: TInstruction): void;
    
    /**
     * Get target-specific type representation.
     * - LLVM: "i32", "i64", "f32", etc.
     * - WebAssembly: "i32", "i64", "f32", etc.
     * - X64: size-based (8, 16, 32, 64 bits)
     */
    getTargetType(type: CompilerType): string;
}
```

### 3. Generator-Specific Plugins

Each generator comes with plugins that understand its IR:

**LLVM Generator includes:**
- Statement plugins (if, while, for, function declarations, etc.)
- Operator plugins (arithmetic, comparison, bitwise, etc.)
- Semantic analyzers (type inference, import tracking)

These plugins **only work with the LLVM CodeGenContext**, which extends the generic `CodeGenContext` with:
- `IRModule` and `IRBlock` IR representation
- `nextSSA()` for SSA register generation
- `nextLabel()` for control flow labels
- Name mangling support for multi-file compilation

## Compiler Execution Flow

```
1. Parse source code with expression plugins
   ↓
2. Register code generator (LLVM, WebAssembly, etc.)
   ↓
3. Compile program:
   a. Parse into AST
   b. Run semantic analysis
   c. Call generator.generate(program, context)
   ↓
4. Generator:
   a. Creates its context implementation
   b. Processes AST nodes
   c. Uses its plugins to emit target-specific code
   d. Returns IR representation as string/bytes
```

## Creating a New Generator

To add a new generator (e.g., WebAssembly):

### Step 1: Create Context Implementation

```typescript
// src/compiler/codegen/wasm/wasm-context.ts
export class WasmCodeGenContextImpl extends CodeGenContextImpl<WasmBlock, WasmInstruction, VariableInfo>
    implements CodeGenContext {
    
    target = CompilationTarget.Web;
    
    emit(instruction: WasmInstruction): void { /* ... */ }
    nextSSA(): string { /* ... */ }
    getTargetType(type: CompilerType): string { /* WAT type string */ }
}
```

### Step 2: Create Generator Class

```typescript
// src/compiler/codegen/wasm/wasm-generator.ts
export class WasmCodeGenerator implements CodeGenerator {
    readonly metadata = { name: 'wasm-generator', version: '1.0.0' };
    readonly supportedTargets = [CompilationTarget.Web];
    
    createContext(compiler: Compiler): CodeGenContext {
        return new WasmCodeGenContextImpl(/* ... */);
    }
    
    generate(program: Program, context: CodeGenContext): string {
        // Emit WebAssembly IR
        return wasmModule.toString();
    }
}
```

### Step 3: Create Plugins (Optional)

If you need custom statement/operator handling, create plugins:

```typescript
// src/compiler/codegen/wasm/plugins/if-statement.ts
export class WasmIfStatementPlugin implements StatementPlugin {
    // ... implement for WebAssembly
}
```

### Step 4: Register in Main

```typescript
// src/main.ts
import { WasmCodeGenerator } from './compiler/codegen/wasm/wasm-generator.js';

// When WebAssembly compilation is requested:
registerCodeGenerator(new WasmCodeGenerator());
```

## Design Principles

1. **Core Compiler is Generator-Agnostic**
   - No imports of backend-specific types (no LLVM, WebAssembly, X64 in core)
   - Uses only abstract `CodeGenContext` interface
   - All backend logic in generators

2. **Plugins are Generator-Specific**
   - Statement plugins live with their generator
   - Can use generator's context-specific methods
   - Example: LLVM plugins use `IRBlock`, `nextSSA()`, etc.

3. **Type System is Backend-Agnostic**
   - `CompilerType` has optional `llvmType` field
   - Other backends can add their own type fields
   - Generators implement `getTargetType()`

4. **Extensibility**
   - New generators don't require compiler changes
   - Generators can be loaded as runtime extensions
   - Full semantic analysis available to all generators

## LLVM as Reference Implementation

The LLVM generator demonstrates this pattern:

```
src/compiler/
├── types.ts              ← Generator-agnostic core types
├── extensions.ts         ← CodeGenerator interface
├── compiler.ts           ← Core compiler loop
└── codegen/
    ├── llvm-generator.ts        ← Generator implementation
    ├── llvm-context.ts          ← LLVM-specific context
    └── llvm-visitor-interface.ts ← LLVM IR builders

src/compiler/plugins/
├── statements/           ← LLVM-specific statement plugins
├── operators/            ← LLVM-specific operator plugins
└── ecmascript-base/      ← LLVM-specific semantic features
```

## Example: Adding an ARM64 Generator

1. Create `src/compiler/codegen/arm64/` with:
   - `arm64-context.ts` - ARM64 context implementation
   - `arm64-generator.ts` - ARM64 code generator
   - `plugins/` - ARM64-specific plugins (if needed)

2. Register in `main.ts`:
   ```typescript
   registerCodeGenerator(new Arm64CodeGenerator());
   ```

3. Compile with `--target arm64`

## Benefits

✅ **Clean Separation**: Generator logic isolated from compiler core
✅ **Extensible**: Add new backends without modifying compiler
✅ **Type Safe**: Each context is strongly typed for its backend
✅ **Testable**: Each generator and plugin can be tested independently
✅ **Maintainable**: Related code (generator + its plugins) lives together
✅ **Flexible**: Plugins can specialize for specific backends
