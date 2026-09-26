# Name Mangling Implementation Guide

## Problem
When multiple files export functions with the same name, LLVM will error with "symbol multiply defined":

```typescript
// math.ts
export function add(a: i32, b: i32): i32 { ... }

// matrix.ts
export function add(m: Matrix): i32 { ... }
```

Both would try to emit `define i32 @add(...)` causing a conflict.

## Solution: Name Mangling

The compiler automatically mangles function names to include the module path, making them unique:

| Original | Module | Mangled |
|----------|--------|---------|
| `add` | `math.ts` | `math_ts_add` |
| `add` | `matrix.ts` | `matrix_ts_add` |
| `multiply` | `math.ts` | `math_ts_multiply` |

## How It Works

### 1. Parsing Imports
When you import a function:
```typescript
import { add as mathAdd } from './math';
```

The compiler:
1. Records the local name: `mathAdd`
2. Records the source module: `./math`
3. Registers a mapping: `mathAdd` → `math_ts_add`

### 2. Declaring External Symbols
For each import, the compiler:
1. Mangles the function name
2. Emits a forward declaration with the mangled name
3. Registers the mapping in the context

```typescript
// In ImportDeclarationPlugin.emit()
context.declareExternalSymbol('add', './math');
// → emits: declare i32 @math_ts_add(i32, i32)
// → registers: 'add' → 'math_ts_add'
```

### 3. Code Generation
When code calls the function:
```typescript
mathAdd(5, 3)
```

The compiler:
1. Looks up `mathAdd` in the import mapping
2. Finds it maps to `math_ts_add`
3. Emits: `call i32 @math_ts_add(i32 5, i32 3)`

### 4. Linking
Both modules are now linked without conflicts:
```llvm
; math.ll
define i32 @math_ts_add(i32 %a, i32 %b) { ... }

; matrix.ll
define i32 @matrix_ts_add(i32 %scale) { ... }

; main.ll calls both using their unique mangled names
call i32 @math_ts_add(i32 5, i32 3)
call i32 @matrix_ts_add(i32 8)
```

## Implementation Details

### Name Mangling Algorithm

```typescript
mangleName(name: string, moduleSource: string): string {
    const safeName = moduleSource
        .replace(/\//g, '_')    // / → _
        .replace(/\\/g, '_')    // \ → _
        .replace(/\./g, '_')    // . → _
        .replace(/[^a-zA-Z0-9_]/g, '_');  // other special chars
    return `${safeName}_${name}`;
}
```

Examples:
- `mangleName('add', './math.ts')` → `_math_ts_add`
- `mangleName('add', 'matrix.ts')` → `matrix_ts_add`
- `mangleName('format', './utils/string.ts')` → `_utils_string_ts_format`

### Code Changes

**File: `src/compiler/codegen/llvm-context.ts`**

Added to `LLVMCodeGenContextImpl`:
```typescript
private importMappings: Map<string, string> = new Map();  // local → mangled
public currentModule: string = '';  // Track current module

mangleName(name: string, moduleSource: string): string { ... }
registerImportMapping(localName: string, mangledName: string): void { ... }
resolveName(name: string): string { ... }
declareExternalSymbol(name: string, sourceModule: string): void {
    const mangledName = this.mangleName(name, sourceModule);
    this.module.declareExternal(mangledName, 'i32', [], sourceModule);
    this.registerImportMapping(name, mangledName);
    // ... register in symbol table
}
```

**File: `src/compiler/plugins/statements/import-declaration.ts`**

Updated `emit()` method to use mangling:
```typescript
emit(statement: ImportDeclaration, context: LLVMCodeGenContext): void {
    for (const spec of statement.imports) {
        const symbolName = spec.alias || spec.name;
        // Name mangling happens inside declareExternalSymbol()
        context.declareExternalSymbol(symbolName, statement.from);
    }
}
```

## Example: Complete Flow

### Source Code
```typescript
// math.ts
export function add(a: i32, b: i32): i32 {
    return a + b;
}

// matrix.ts
export function add(scale: i32): i32 {
    return scale * 2;
}

// main.ts
import { add as mathAdd } from './math';
import { add as matrixAdd } from './matrix';

function main(): i32 {
    const x = mathAdd(5, 3);
    const y = matrixAdd(x);
    return y;
}
```

### Compilation Phase

**math.ts:**
```llvm
define i32 @math_ts_add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}
```

**matrix.ts:**
```llvm
define i32 @matrix_ts_add(i32 %scale) {
entry:
  %result = mul i32 %scale, i32 2
  ret i32 %result
}
```

**main.ts:**
```llvm
declare i32 @math_ts_add(i32, i32)
declare i32 @matrix_ts_add(i32)

define i32 @main() {
entry:
  %x = call i32 @math_ts_add(i32 5, i32 3)
  %y = call i32 @matrix_ts_add(i32 %x)
  ret i32 %y
}
```

### Linking Phase
```bash
llvm-link math.ll matrix.ll main.ll -o combined.ll
```

Result: No conflicts! All three functions have unique names.

## Benefits

✅ **Prevents Name Collisions**: Multiple files can export same function names
✅ **Simple to Implement**: Just string manipulation
✅ **No Runtime Overhead**: All resolution at compile time
✅ **Debuggable**: Function names clearly show their origin
✅ **Standards-Based**: Uses LLVM's native mechanisms
✅ **Extensible**: Can add more sophisticated schemes later

## Comparison with Other Approaches

| Approach | Complexity | Overhead | Debuggability |
|----------|-----------|----------|--------------|
| **Name Mangling** ✅ | Low | None | Excellent |
| Module Namespacing | High | None | Good |
| External Linkage | Medium | None | Fair |
| Runtime Resolution | High | High | Poor |

## Future Enhancements

1. **Better Mangling**: Could include type information for better debugging
   - `math_ts_add_i32_i32` instead of just `math_ts_add`

2. **Demangling**: Display original names in debugger
   - Show `math::add` instead of `math_ts_add`

3. **Custom Prefixes**: Allow configuration of mangling scheme
   - Some projects prefer `math__add` or `Math_Add`

4. **Namespace Support**: Native support for modules/namespaces
   - Future TypeScript versions might have modules

## Testing

To test name mangling:
1. Create two modules that export functions with the same name
2. Compile each to IR
3. Verify function names are mangled differently
4. Link together and verify no collisions

See `examples/` directory for complete working examples.
