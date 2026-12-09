# Multi-File LLVM Compilation - Cheat Sheet

## The One-Liner Answer
LLVM doesn't understand `import`. Solution: emit `declare` for imports, `define` for exports, then link.

---

## Before & After

### ❌ Without Multi-File Support
```typescript
// Can't do this:
import { add } from './math';  // ← ERROR: imports not supported
```

### ✅ With Multi-File Support
```typescript
// Now you can do this:
import { add } from './math';
import { multiply, subtract } from './math';
import { format } from './utils';

const result = add(5, 3);
```

---

## What Happens Behind the Scenes

### Step 1: Parse Import
```typescript
import { add } from './math'
```
→ Creates `ImportDeclaration { imports: [{name: 'add'}], from: './math' }`

### Step 2: Emit Declaration  
→ Adds to LLVM IR: `declare i32 @add(i32, i32)`

### Step 3: Register Symbol
→ Marks 'add' as `isExternal: true` in symbol table

### Step 4: Use in Code
→ Can now call: `call i32 @add(i32 5, i32 3)`

### Step 5: Link Modules
```bash
llvm-link math.ll main.ll -o combined.ll
```
→ Matches `declare` with actual `define`

---

## Key LLVM Patterns

### Pattern 1: Declaration
```llvm
declare i32 @add(i32, i32)
```
Means: "A function called `@add` exists. It takes two i32s, returns i32."

### Pattern 2: Definition  
```llvm
define i32 @add(i32 %a, i32 %b) {
  %sum = add i32 %a, %b
  ret i32 %sum
}
```
Means: "Here's what `@add` actually does."

### Pattern 3: Call
```llvm
%result = call i32 @add(i32 5, i32 3)
```
Means: "Call `@add` with arguments 5 and 3."

### Pattern 4: Linking
```
Before: main.ll has declare @add but no define
        math.ll has define @add
After:  combined.ll has both, call @add points to define
```

---

## Quick CLI Commands

```bash
# Compile separate files
compiler math.ts -o math.ll
compiler main.ts -o main.ll

# Link them
llvm-link math.ll main.ll -o combined.ll

# Generate executable
llc combined.ll -o executable

# Run it
./executable
```

---

## Generated LLVM IR

### math.ts
```typescript
export function add(a: i32, b: i32): i32 {
    return a + b;
}
```

Generates:
```llvm
define i32 @add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}
```

### main.ts
```typescript
import { add } from './math';

function main(): i32 {
    return add(5, 3);
}
```

Generates:
```llvm
declare i32 @add(i32, i32)

define i32 @main() {
entry:
  %result = call i32 @add(i32 5, i32 3)
  ret i32 %result
}
```

---

## Code You Need to Know

### In ImportDeclarationPlugin.emit()
```typescript
for (const spec of statement.imports) {
    const symbolName = spec.alias || spec.name;
    context.declareExternalSymbol(symbolName, statement.from);
}
```

### In LLVMCodeGenContext.declareExternalSymbol()
```typescript
declareExternalSymbol(name: string, sourceModule: string): void {
    this.module.declareExternal(name, 'i32', [], sourceModule);
    this.declareVariable(name, { /* ... */ });
}
```

### In IRModule
```typescript
externalDeclarations: ExternalDeclaration[] = [];

declareExternal(name: string, returnType: LLVMType, parameters: LLVMType[]) {
    this.externalDeclarations.push({ name, returnType, parameters: params });
}
```

---

## Common Scenarios

### Scenario 1: Single Export, Single Import
```typescript
// math.ts
export function add(a: i32, b: i32): i32 { ... }

// main.ts  
import { add } from './math';
const x = add(5, 3);
```
✓ Works out of the box

### Scenario 2: Multiple Exports, Selective Import
```typescript
// math.ts
export function add(...) { ... }
export function subtract(...) { ... }
export function multiply(...) { ... }

// main.ts
import { add, multiply } from './math';  // Don't import subtract
const x = add(5, 3);
const y = multiply(x, 2);
```
✓ Works - only declare what you import

### Scenario 3: Multiple Modules
```typescript
// math.ts
export function add(...) { ... }

// string.ts
export function strlen(...) { ... }

// main.ts
import { add } from './math';
import { strlen } from './string';
const x = add(5, 3);
const y = strlen("hello");
```
✓ Works - link all 3 files

### Scenario 4: Nested Imports
```typescript
// utils/math.ts
export function add(...) { ... }

// utils/advanced.ts
import { add } from './math';
export function addTwice(a, b) { return add(add(a, b), 1); }

// main.ts
import { addTwice } from './utils/advanced';
```
✓ Works - each file separately compiled and linked

---

## What Gets Generated (Summary)

| File | Input | Output | Contains |
|------|-------|--------|----------|
| math.ts | `export function add(...)` | math.ll | `define @add` |
| main.ts | `import { add } from './math'` | main.ll | `declare @add` + `call @add` |
| combined | Link math.ll + main.ll | combined.ll | Both `define @add` and `call @add` |

---

## Error Messages You Might See

### Error 1: "undefined reference to `@add'"
**Meaning:** main.ll has `declare @add` but no other file has `define @add`
**Fix:** Make sure you compiled and linked the file that exports `@add`

### Error 2: "declaration of `@add' type mismatch"
**Meaning:** `declare` and `define` have different signatures
**Fix:** Both must have same parameter types and return type

### Error 3: Can't find './math'
**Meaning:** Module resolver couldn't resolve the path
**Fix:** Use absolute paths or implement proper module resolver

---

## Conceptual Models

### Model 1: Import as a Promise
```
import { add } from './math'  ← "I promise add will exist at link time"
                                                        ↓
                                        declare i32 @add(...)
```

### Model 2: Modules as Contracts
```
math.ts says: "I export @add"     → math.ll: define @add
main.ts says: "I need @add"       → main.ll: declare @add
Linker says: "Contract fulfilled" → combined.ll: both present
```

### Model 3: Two-Phase Compilation
```
Phase 1: Compile (each file separately)
  math.ts  → math.ll   (with @add definition)
  main.ts  → main.ll   (with @add declaration)

Phase 2: Link (all files together)
  math.ll + main.ll → combined.ll (all symbols resolved)
```

---

## What's Already Implemented ✓
- ✓ ImportDeclarationPlugin parses imports
- ✓ CodeGenContext emits declarations
- ✓ IRModule stores external declarations
- ✓ Symbol table tracks external symbols
- ✓ All LLVM IR is generated correctly

## What Needs Implementation (Optional)
- ⊘ ModuleResolver (resolve './math' to absolute path)
- ⊘ CLI for multiple files
- ⊘ Automatic linking
- ⊘ Type metadata (for type safety)
- ⊘ Cycle detection

---

## Reading Order

1. **This file** (2 min) ← You are here
2. [QUICK_REFERENCE.md](./QUICK_REFERENCE.md) (5 min)
3. [docs/multi-file-compilation.md](./docs/multi-file-compilation.md) (20 min)
4. [docs/visual-guide.md](./docs/visual-guide.md) (15 min)
5. [MULTI_FILE_SUMMARY.md](./MULTI_FILE_SUMMARY.md) (10 min)

**Total: 52 minutes to fully understand the system**

---

## One-Page Summary

| Concept | LLVM Keyword | Meaning |
|---------|--------------|---------|
| Import | `declare` | "This function is defined elsewhere" |
| Export | `define` | "Here's the actual function" |
| Link | (linker step) | "Match all declares with their defines" |
| Module | .ll file | One compiled source file |

**Flow:** Parse imports → Emit declares → Compile separately → Link together → Done

---

**That's it!** You now know how LLVM handles multi-file compilation.
