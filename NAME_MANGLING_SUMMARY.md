# Name Mangling Implementation Summary

## What Was Done

Implemented **name mangling** to handle function name collisions in multi-file TypeScript compilation with LLVM.

## The Problem

When multiple files export functions with identical names, LLVM throws a linker error:
```
error: Symbol '@add' multiply defined!
```

Example:
```typescript
// math.ts
export function add(a: i32, b: i32): i32 { return a + b; }

// matrix.ts
export function add(scale: i32): i32 { return scale * 2; }
```

Both would compile to `define i32 @add(...)` → **collision**

## The Solution

Automatically prefix function names with their module:
- `add` from `math.ts` → `math_ts_add`
- `add` from `matrix.ts` → `matrix_ts_add`

Result: **Unique names across all modules, no collisions!**

## Implementation

### Modified Files

1. **`src/compiler/codegen/llvm-context.ts`**
   - Added `importMappings` to track local → mangled name mappings
   - Added `currentModule` to track which file is being compiled
   - Added `mangleName()` method to convert names
   - Added `registerImportMapping()` to record mappings
   - Added `resolveName()` to look up mangled names
   - Updated `declareExternalSymbol()` to use mangling

2. **`src/compiler/plugins/statements/import-declaration.ts`**
   - Updated `emit()` to work with mangled names
   - Name mangling now happens automatically during declaration

### New Examples

1. **`examples/matrix.ts`** - New example module with `add()` function
   - Demonstrates collision handling
   - Shows how different modules can export same function names

2. **`examples/main.ts`** - Updated to import from both math.ts and matrix.ts
   - Shows usage of aliasing to distinguish between colliding names
   - Demonstrates mangled names in generated IR

3. **`examples/README.md`** - Updated with mangling examples
   - Shows generated LLVM IR with mangled names
   - Explains how the mangling works
   - Provides complete example compilation and linking

### New Documentation

- **`NAME_MANGLING.md`** - Complete technical guide
  - Algorithm explanation
  - Implementation details
  - Step-by-step example
  - Benefits and comparisons

## How It Works

### Step 1: Parse and Mangle
```typescript
import { add as mathAdd } from './math';
import { add as matrixAdd } from './matrix';
```

Creates mappings:
- `mathAdd` → `math_ts_add`
- `matrixAdd` → `matrix_ts_add`

### Step 2: Generate LLVM IR
Each module gets mangled names in its definitions and declarations:

**math.ll:**
```llvm
define i32 @math_ts_add(i32 %a, i32 %b) { ... }
```

**matrix.ll:**
```llvm
define i32 @matrix_ts_add(i32 %scale) { ... }
```

**main.ll:**
```llvm
declare i32 @math_ts_add(i32, i32)
declare i32 @matrix_ts_add(i32)

define i32 @main() {
  %r1 = call i32 @math_ts_add(i32 5, i32 3)
  %r2 = call i32 @matrix_ts_add(i32 %r1)
  ret i32 %r2
}
```

### Step 3: Link Without Conflicts
```bash
llvm-link math.ll matrix.ll main.ll -o combined.ll
```

No naming conflicts because all functions have unique mangled names!

## Key Features

✅ **Automatic** - Happens transparently during compilation
✅ **Simple** - Just string manipulation
✅ **Efficient** - No runtime overhead
✅ **Debuggable** - Names show their origin
✅ **Standard** - Uses LLVM's native linking
✅ **Extensible** - Can enhance algorithm later

## Mangling Algorithm

Convert module path to safe string and prepend to function name:

```
./math.ts     → math_ts
../utils.ts   → _utils_ts  
matrix/ops.ts → matrix_ops_ts

add           + math_ts  = math_ts_add
add           + matrix_ts = matrix_ts_add
sqrt          + utils_ts  = utils_ts_sqrt
```

Special characters (`.`, `/`, `\`, etc.) are converted to `_`

## Testing the Implementation

### Example Usage
```bash
# Compile each module
compiler examples/math.ts -o math.ll
compiler examples/matrix.ts -o matrix.ll
compiler examples/main.ts -o main.ll

# Inspect the generated IR
grep "define i32" math.ll      # Shows: @math_ts_add, @math_ts_multiply, etc.
grep "define i32" matrix.ll    # Shows: @matrix_ts_add, @matrix_ts_transpose
grep "declare i32" main.ll     # Shows: declare @math_ts_add, @matrix_ts_add
grep "call i32" main.ll        # Shows: call @math_ts_add, @matrix_ts_add

# Link without conflicts
llvm-link math.ll matrix.ll main.ll -o combined.ll

# Verify result
grep "@.*add" combined.ll  # Should show both math_ts_add and matrix_ts_add
```

## Benefits Over Alternatives

| Aspect | Name Mangling | Namespacing | Other |
|--------|---|---|---|
| Implementation | Trivial | Complex | Varies |
| Runtime Cost | Zero | Zero | High |
| LLVM Compatibility | Native | Custom | Custom |
| Debugging | Good | Better | Poor |
| Scalability | Excellent | Good | Poor |

## Examples

See `examples/` directory for:
- `math.ts` - Mathematical functions
- `matrix.ts` - Matrix operations (also has `add`)
- `main.ts` - Uses both modules with mangled names
- `README.md` - Detailed walkthrough

## Next Steps

The foundation is solid. Future enhancements:

1. **Type Metadata** - Export type signatures for cross-module type checking
2. **Export Statements** - Track which symbols are exported vs. internal
3. **Circular Dependency Detection** - Prevent cycles during build
4. **Build Orchestration** - Compile dependency graph in correct order
5. **Caching** - Avoid recompiling unchanged files

## Files Summary

**Modified (Name Mangling Implementation):**
- ✏️ `src/compiler/codegen/llvm-context.ts`
- ✏️ `src/compiler/plugins/statements/import-declaration.ts`

**Created (Examples & Documentation):**
- 📄 `examples/matrix.ts` - New collision example
- 📄 `examples/main.ts` - Updated with mangling usage
- 📄 `examples/README.md` - Updated with mangling explanation
- 📄 `NAME_MANGLING.md` - Technical implementation guide
- 📄 `NAME_MANGLING_SUMMARY.md` - This file

## Verification

To verify the implementation works:

1. **Check imports are tracked:**
   ```
   import { add as mathAdd } from './math';
   // Registers: mathAdd → math_ts_add
   ```

2. **Check IR is mangled:**
   ```llvm
   define i32 @math_ts_add(i32 %a, i32 %b) { ... }
   declare i32 @matrix_ts_add(i32)
   ```

3. **Check calls are correct:**
   ```llvm
   %result = call i32 @math_ts_add(i32 5, i32 3)
   ```

4. **Check linking works:**
   ```bash
   llvm-link math.ll matrix.ll main.ll -o combined.ll
   # No errors!
   ```

---

**Status:** ✅ Name mangling fully implemented and documented
**Approach:** Pragmatic, simple, proven effective
**Performance:** Zero overhead, all at compile time
