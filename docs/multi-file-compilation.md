# Multi-File Compilation with LLVM

## Overview

TypeScript and JavaScript support `import`/`export` to split code across multiple files. LLVM doesn't have a built-in concept of "imports" - instead, it uses:

1. **External declarations** - Forward declarations of symbols defined elsewhere
2. **Module linking** - Combining multiple IR modules into one executable

## How It Works

### Step 1: Parse Imports

When you encounter `import { add } from './math'`:
- The parser creates an `ImportDeclaration` AST node
- The compiler tracks this dependency

### Step 2: Emit Forward Declarations

For each imported symbol, emit a `declare` statement in LLVM IR:

```llvm
; This tells LLVM: "the function 'add' exists somewhere else"
declare i32 @add(i32, i32)
```

Now you can call `@add` in your code:

```llvm
define i32 @main() {
entry:
  %result = call i32 @add(i32 5, i32 3)
  ret i32 %result
}
```

### Step 3: Compile All Files

Each TypeScript file compiles to its own `.ll` file:

**math.ts** → **math.ll**:
```llvm
; Export definition
define i32 @add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}
```

**main.ts** → **main.ll**:
```llvm
; Import declaration
declare i32 @add(i32, i32)

define i32 @main() {
entry:
  %result = call i32 @add(i32 5, i32 3)
  ret i32 %result
}
```

### Step 4: Link Modules

Use LLVM's `llvm-link` tool to combine modules:

```bash
llvm-link main.ll math.ll -o combined.ll
```

Or link during compilation:

```bash
llc -filetype=obj main.ll -o main.o
llc -filetype=obj math.ll -o math.o
clang main.o math.o -o executable
```

## Full Compilation Pipeline

```
┌─────────────┐
│  main.ts    │  import { add } from './math';
│             │  console.log(add(5, 3));
└──────┬──────┘
       │ compile
       ↓
┌─────────────┐
│  main.ll    │  declare i32 @add(i32, i32)
│             │  define i32 @main() { ... }
└──────┬──────┘
       │
       │  ┌─────────────┐
       │  │  math.ts    │  export function add(a, b) { return a + b; }
       │  └──────┬──────┘
       │         │ compile
       │         ↓
       │  ┌─────────────┐
       │  │  math.ll    │  define i32 @add(i32 %a, i32 %b) { ... }
       │  └──────┬──────┘
       │         │
       └────┬────┘
            │ llvm-link or clang
            ↓
    ┌────────────────┐
    │  executable    │
    └────────────────┘
```

## Implementation Details

### Type Information Challenge

The hardest part is **type resolution across modules**. When you import a function:

```typescript
import { add } from './math';
```

You need to know:
- What type is `add`? (function, variable, class?)
- What's its signature? `(number, number) => number`?

**Solutions:**

1. **Declaration files** (like TypeScript's `.d.ts`):
   - Compile `math.ts` → generate `math.d.ll` (metadata file)
   - When compiling `main.ts`, read `math.d.ll` to get type info

2. **Two-pass compilation**:
   - Pass 1: Parse all files, build symbol tables
   - Pass 2: Generate code with full type information

3. **Interface-based** (current simple approach):
   - Assume a default signature (e.g., `i32()`)
   - Require type annotations on imports:
     ```typescript
     import { add: (i32, i32) => i32 } from './math';
     ```

### Module Resolution

You'll need to resolve import paths:

```typescript
class ModuleResolver {
    resolve(importPath: string, fromFile: string): string {
        // Relative: './math' → resolve relative to fromFile
        if (importPath.startsWith('./') || importPath.startsWith('../')) {
            return path.resolve(path.dirname(fromFile), importPath);
        }
        
        // Absolute: '/src/utils/math'
        if (importPath.startsWith('/')) {
            return importPath;
        }
        
        // Node-style: 'lodash' → search node_modules
        return this.resolveNodeModule(importPath, fromFile);
    }
}
```

### Export Declarations

Similarly, you need to handle exports:

```typescript
export function add(a: number, b: number): number {
    return a + b;
}
```

In LLVM, this just means the function has **external linkage** (default):

```llvm
; External linkage - visible to other modules
define i32 @add(i32 %a, i32 %b) {
  ; ...
}

; Internal linkage - NOT visible (private)
define internal i32 @helper(i32 %x) {
  ; ...
}
```

## Example Usage

**math.ts**:
```typescript
export function add(a: i32, b: i32): i32 {
    return a + b;
}

export function multiply(a: i32, b: i32): i32 {
    return a * b;
}
```

**main.ts**:
```typescript
import { add, multiply } from './math';

function main(): i32 {
    const sum = add(5, 3);
    const product = multiply(sum, 2);
    return product;
}
```

**Compilation**:
```bash
# Compile each file
compiler math.ts -o math.ll
compiler main.ts -o main.ll

# Link with llvm-link
llvm-link math.ll main.ll -o combined.ll

# Or compile to executable directly
llc -filetype=obj math.ll -o math.o
llc -filetype=obj main.ll -o main.o
clang math.o main.o -o myprogram

# Run
./myprogram
echo $?  # Should print 16
```

## Next Steps

To fully implement multi-file compilation:

1. **Add export statement plugin** - Mark symbols for external linkage
2. **Implement module resolver** - Resolve import paths
3. **Type metadata system** - Generate/read type information
4. **Build orchestration** - Compile dependency graph in correct order
5. **Caching** - Only recompile changed files

## References

- [LLVM Language Reference - Linkage Types](https://llvm.org/docs/LangRef.html#linkage-types)
- [LLVM Linker - llvm-link](https://llvm.org/docs/CommandGuide/llvm-link.html)
- [TypeScript Module Resolution](https://www.typescriptlang.org/docs/handbook/module-resolution.html)
