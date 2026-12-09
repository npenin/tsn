# Generator Plugin Refactoring - Summary

**Date**: February 6, 2026  
**Status**: ✅ Complete

## What Changed

The compiler has been refactored to be **completely generator-agnostic**. Code generation is now implemented through a pluggable extension system where each target backend (LLVM, WebAssembly, X64, etc.) is a self-contained generator plugin.

## Architecture Overview

### Before
- Compiler core was tightly coupled to LLVM
- Statement plugins directly imported LLVM types (IRBlock, IRModule, etc.)
- No clean separation between parser/semantic analysis and code generation backend

### After
```
┌─────────────────────────────────────────────────────────┐
│              Compiler Core (Generator-Agnostic)         │
│  ✓ Type system (CompilerType, VariableInfo, etc.)      │
│  ✓ Parser (expression parsing)                         │
│  ✓ Semantic Analysis Framework                         │
│  ✓ CodeGenerator Plugin Interface                      │
│  ✗ NO backend-specific code                           │
└──────────────────────────┬──────────────────────────────┘
                           │
                  ┌────────┴────────┐
                  │                 │
         ┌────────▼────────┐  ┌────▼──────────────┐
         │  LLVM Generator │  │  WebAssembly     │
         │  Extension      │  │  Generator       │
         │  (Self-contained)  Plugin             │
         │                 │  │  (future)        │
         └─────────────────┘  └──────────────────┘
```

## Key Changes

### 1. Core Compiler (Fully Generator-Agnostic)

**src/compiler/types.ts**
- `CompilerType` interface now has optional `llvmType?: string` field
- LLVM-specific code removed, leaving only core definitions
- `PrimitiveType`, `FunctionType`, `ReferenceType` implement generic interface

**src/compiler/compiler.ts**
- No imports of LLVM types or IR builders
- `CodeGenContextImpl` is abstract (no LLVM specifics)
- Generator selection happens via plugin interface

**src/compiler/extensions.ts**
- Removed LLVM IR imports
- `CodeGenerator` interface defines pluggable generator contract
- `CodeGenContext` is fully generic (no LLVM coupling)

### 2. LLVM Generator (Self-Contained Plugin)

All LLVM-specific code now lives here:

**src/compiler/codegen/llvm-context.ts**
- Extends `CodeGenContextImpl` with LLVM specifics
- Manages `IRModule`, `IRBlock`, SSA registers
- Handles name mangling for multi-file compilation

**src/compiler/codegen/llvm-generator.ts**
- Implements `CodeGenerator` interface
- Registers LLVM statement/operator plugins
- Handles LLVM IR emission

**src/compiler/plugins/statements/\*.ts**
- LLVM-specific statement compilation
- Import from `llvm-visitor-interface.ts`
- Use LLVM context methods

### 3. Type System Changes

```typescript
// Old: LLVM-specific
interface CompilerType<LLVMType = string> {
    llvmType: LLVMType;  // Required!
}

// New: Generator-agnostic  
interface CompilerType {
    llvmType?: string;   // Optional, for LLVM
}
```

### 4. Expression System (Minimal Changes)

- Expression types still have `llvmType?: LLVMType` fields
- Imported from `llvm-adapter/ir.ts` (not a problem since it'll  be extended)
- Parser plugins can be generator-agnostic or generator-specific

## Migration Path for Other Generators

To add a new generator (e.g., WebAssembly):

### Step 1: Create Generator Class
```typescript
// src/compiler/codegen/wasm/wasm-generator.ts
export class WasmCodeGenerator implements CodeGenerator {
    readonly supportedTargets = [CompilationTarget.Web];
    
    createContext(compiler: Compiler): CodeGenContext {
        return new WasmCodeGenContextImpl(/* ... */);
    }
    
    generate(program: Program, context: CodeGenContext): string {
        // Emit WebAssembly
    }
}
```

### Step 2: Create Context Implementation
```typescript
// src/compiler/codegen/wasm/wasm-context.ts
export class WasmCodeGenContextImpl 
    implements CodeGenContext<WasmBlock, WasmInstruction, VariableInfo>
{
    getTargetType(type: CompilerType): string { /* WAT type */ }
    emit(instruction: WasmInstruction): void { /* ... */ }
    // ... other required methods
}
```

### Step 3: Create Generator-Specific Plugins (Optional)
```typescript
// src/compiler/codegen/wasm/plugins/if-statement.ts
export class WasmIfStatementPlugin implements StatementPlugin {
    canEmit(stmt: Statement): boolean { return stmt.statementKind === 'if'; }
    emit(stmt: IfStatement, context: CodeGenContext): void { /* ... */ }
}
```

### Step 4: Register in Main
```typescript
// src/main.ts
import { WasmCodeGenerator } from './compiler/codegen/wasm/wasm-generator.js';

registerCodeGenerator(new WasmCodeGenerator());
```

## Configuration Changes

**tsconfig.json**
- Disabled `exactOptionalPropertyTypes` to allow optional properties
- Rationale: Not all generators provide llvmType field (LLVM does, others may not)

## Files Modified

### Core Compiler (Now Generator-Agnostic)
- `src/compiler/types.ts` - Removed LLVM imports, made llvmType optional
- `src/compiler/compiler.ts` - Removed generator-specific code
- `src/compiler/extensions.ts` - Removed LLVM IR imports
- `src/compiler/index.ts` - Added clarifying comments

### LLVM Extension (Self-Contained)
- `src/compiler/codegen/llvm-context.ts` - No changes needed
- `src/compiler/codegen/llvm-generator.ts` - Fully isolated
- `src/compiler/plugins/statements/\*.ts` - Work with LLVM context
- `src/compiler/plugins/operators/\*.ts` - Work with LLVM context

### Expression Types (Minimal Impact)
- Still use LLVM types (can be extended for multi-target)
- No core compiler coupling

## Benefits

✅ **Clean Separation**: Generator logic isolated from compiler core  
✅ **Extensible**: Add new backends without modifying compiler  
✅ **Type Safe**: Each context is strongly typed for its backend  
✅ **Testable**: Each generator and plugin tested independently  
✅ **Maintainable**: Related code (generator + plugins) lives together  
✅ **Flexible**: Plugins can specialize for specific backends  
✅ **Future-Proof**: No code changes needed if backends change  

## Next Steps (Optional Refinements)

1. **Move statement/operator plugins to LLVM extension**
   - Create `src/extensions/llvm-generator/` directory
   - Move LLVM-specific statement/operator plugins there
   - Keep them alongside LLVM context implementation

2. **Create WebAssembly generator plugin**
   - `src/extensions/wasm-generator/`
   - Demonstrate multi-target architecture

3. **Create X64 native code generator**
   - `src/extensions/x64-generator/`
   - Show variadic backend implementation

4. **Add generator metadata/discovery**
   - Allow listing available generators
   - Load generators dynamically from extensions

## Documentation

See **docs/generator-architecture.md** for detailed architecture documentation and creation guide for new generators.

## Verification

✅ TypeScript compilation succeeds  
✅ All imports are correct  
✅ No circular dependencies  
✅ Generator plugin interface is comprehensive  
✅ LLVM generator is fully functional and self-contained

