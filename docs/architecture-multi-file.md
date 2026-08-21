# LLVM Multi-File Compilation Architecture

## Problem Statement

Traditional LLVM compilers work with single files. When adding TypeScript support, you need a way to handle:
- `import { foo } from './module'` - Reference symbols from other files
- `export function bar() { }` - Make symbols visible to other files
- Module resolution - Find files on disk (relative paths, package resolution, etc.)
- Type information across files - Know function signatures without seeing implementation

## Solution Overview

This LLVM compiler implements multi-file support through **external declarations** and **module linking**:

```
File A (math.ts)          File B (main.ts)
    ↓                              ↓
  Compile                        Compile
    ↓                              ↓
 math.ll                         main.ll
(definitions)           (declarations + code)
    ↓                              ↓
    └──────────→ Link ←────────────┘
                 ↓
           combined.ll
           (all symbols resolved)
```

## Key Components Implemented

### 1. Import Declaration Plugin
**File**: [src/compiler/plugins/statements/import-declaration.ts](../src/compiler/plugins/statements/import-declaration.ts)

Parses TypeScript-style imports:
```typescript
import { add, multiply } from './math';
import defaultExport from './module';
```

**What it does**:
- Parses import syntax
- Registers imported symbols as "external" 
- Doesn't generate any IR code (imports are compile-time metadata)

### 2. External Declaration System
**Files**: 
- [src/llvm-adapter/ir.ts](../src/llvm-adapter/ir.ts) - `IRModule.declareExternal()`
- [src/compiler/codegen/llvm-visitor-interface.ts](../src/compiler/codegen/llvm-visitor-interface.ts) - `declareExternalSymbol()` interface
- [src/compiler/codegen/llvm-context.ts](../src/compiler/codegen/llvm-context.ts) - Implementation

**What it does**:
Emits LLVM forward declarations:
```llvm
declare i32 @add(i32, i32)
declare i32 @multiply(i32, i32)
```

These tell LLVM: "These functions exist, defined elsewhere"

### 3. Variable Registration with External Flag
**File**: [src/compiler/types.ts](../src/compiler/types.ts)

Added `isExternal?: boolean` to `VariableInfo` to track:
- Which symbols come from imports
- Whether they're user-defined or external
- How to treat them during semantic analysis

### 4. Module Declarations Support
**File**: [src/llvm-adapter/ir.ts](../src/llvm-adapter/ir.ts)

Enhanced `IRModule` with:
```typescript
interface ExternalDeclaration {
    name: string;                    // @add
    returnType: LLVMType;            // i32
    parameters: LLVMType[];          // [i32, i32]
    sourceModule: string | undefined; // './math'
}

class IRModule {
    externalDeclarations: ExternalDeclaration[] = [];
    declareExternal(name, returnType, parameters, sourceModule)
}
```

## Compilation Pipeline

### Step 1: Parse Imports
When `import { add } from './math'` is encountered:
- Parser creates `ImportDeclaration` AST node
- Tracks: imports = [{name: 'add', alias: undefined}], from = './math'

### Step 2: Generate Forward Declarations
For each imported symbol:
```typescript
context.declareExternalSymbol('add', './math');
```

This emits to the IR module:
```llvm
declare i32 @add(i32, i32)
```

### Step 3: Compile All Files Independently
Each file compiles to its own `.ll` file:

**math.ll**:
```llvm
define i32 @add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}
```

**main.ll**:
```llvm
declare i32 @add(i32, i32)

define i32 @main() {
entry:
  %result = call i32 @add(i32 5, i32 3)
  ret i32 %result
}
```

### Step 4: Link
Use LLVM tools to combine modules:
```bash
# Option 1: Use llvm-link
llvm-link math.ll main.ll -o combined.ll

# Option 2: Use system linker
llc -filetype=obj math.ll -o math.o
llc -filetype=obj main.ll -o main.o
clang math.o main.o -o executable
```

Result: All external references are resolved!

## LLVM Linkage Types

The system relies on LLVM's **external linkage** (the default):

```llvm
; External linkage - visible to other modules
define i32 @add(i32 %a, i32 %b) { ... }

; Internal linkage - NOT visible (use for private functions)
define internal i32 @helper(i32 %x) { ... }

; Forward declaration - signal that definition exists elsewhere
declare i32 @add(i32, i32)
```

When linking:
1. LLVM finds the `declare` statement in main.ll
2. LLVM finds the `define` in math.ll
3. LLVM validates they match (both have same signature)
4. LLVM repoints all calls to the actual implementation

## Current Limitations & Future Work

### Type Information Challenge

**Problem**: When compiling main.ts, we need to know:
- What is `add`? (function, variable, class?)
- Signature: `(i32, i32) => i32`?

**Current Solution**: Assume default signature
```typescript
declareExternal(name, 'i32', [], sourceModule); // Assumes () => i32
```

**Future Solutions**:

1. **Declaration Files** (like TypeScript `.d.ts`)
   - Generate `math.d.ll` with type metadata
   - Read during compilation of imports
   ```typescript
   ; math.d.ll
   declare i32 @add(i32, i32)
   declare i32 @multiply(i32, i32)
   ```

2. **Two-Pass Compilation**
   - Pass 1: Parse all files, build symbol table
   - Pass 2: Compile with full type info
   ```typescript
   const resolver = new ModuleResolver();
   const allFiles = findAllFiles();
   const symbols = buildSymbolTable(allFiles); // Pass 1
   for (const file of allFiles) {
       compile(file, symbols); // Pass 2
   }
   ```

3. **Type Annotations in Imports**
   - Require explicit signatures
   ```typescript
   import { add: (i32, i32) => i32 } from './math';
   ```

### Module Resolution

**What's Needed**: Resolve import paths to actual files
```typescript
class ModuleResolver {
    resolve(importPath: string, fromFile: string): string {
        // './math' → resolve relative to fromFile
        // '/absolute/path' → use as-is
        // 'lodash' → search node_modules
    }
}
```

**Usage**:
```typescript
const importPath = './math';
const fromFile = '/project/src/main.ts';
const resolvedPath = resolver.resolve(importPath, fromFile);
// Result: /project/src/math.ts
```

### Export Statements

Need to mark which symbols are exported:
```typescript
export function add(a: i32, b: i32): i32 { ... }
export const PI = 3.14159;
```

This controls LLVM linkage:
```llvm
; Exported - external linkage (visible to other modules)
define i32 @add(i32 %a, i32 %b) { ... }

; Not exported - internal linkage (private to this module)
define internal i32 @helper(i32 %x) { ... }
```

### Circular Dependency Detection

Prevent cycles:
```
A imports B
B imports A    ← CYCLE! Linker will fail
```

Solution: During import resolution, track import chain and detect cycles before compilation.

## Architecture Benefits

✅ **Separation of Concerns**: Each file compiles independently
✅ **Parallel Compilation**: Multiple files can compile in parallel
✅ **No Runtime Overhead**: All linking happens at compile time
✅ **Native Performance**: Final executable has zero import overhead
✅ **Standard Approach**: Uses LLVM's built-in linking mechanisms
✅ **Reusable Modules**: Compile once, link many times

## Integration with Build Systems

To build a complete multi-file project:

```typescript
const compiler = new MultiFileCompiler({
    target: CompilationTarget.X64,
    optimization: 2,
});

// 1. Discover all files
const sourceFiles = glob.sync('src/**/*.ts');

// 2. Resolve dependencies
const resolver = new ModuleResolver();
const graph = buildDependencyGraph(sourceFiles, resolver);

// 3. Compile in topological order (or in parallel with caching)
const compiled = new Map<string, IRModule>();
for (const file of topologicalSort(graph)) {
    const imports = graph.get(file);
    const importedModules = imports.map(f => compiled.get(f));
    compiled.set(file, compiler.compile(file, importedModules));
}

// 4. Link all modules
const linked = llvmLink(Array.from(compiled.values()));

// 5. Generate executable
const executable = compiler.generateExecutable(linked, 'output');
```

## References

- [LLVM Language Reference - Linkage Types](https://llvm.org/docs/LangRef.html#linkage-types)
- [LLVM Linker Documentation](https://llvm.org/docs/CommandGuide/llvm-link.html)
- [TypeScript Module Resolution](https://www.typescriptlang.org/docs/handbook/module-resolution.html)
- [CommonJS Module System](https://nodejs.org/api/modules.html)

## Testing

See [examples/](../examples/) for working examples of multi-file compilation.

Key test cases to implement:
- [ ] Simple import/export
- [ ] Named and default exports
- [ ] Circular dependency detection
- [ ] Multiple imports from same module
- [ ] Module resolution (relative, absolute, node_modules)
- [ ] Type signature validation across modules
- [ ] Caching compiled modules
- [ ] Incremental recompilation
