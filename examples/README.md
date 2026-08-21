# Multi-File Compilation Example with Name Mangling

This directory contains examples of how to use the multi-file compilation feature, including how name mangling handles function name collisions.

## Files

- **math.ts** - Module that exports mathematical functions (`add`, `multiply`, `subtract`)
- **matrix.ts** - Module that also exports an `add` function (for matrix operations)
- **main.ts** - Main program that imports from both math.ts and matrix.ts

## Name Mangling: Handling Collisions

Both `math.ts` and `matrix.ts` export a function called `add`. Without name mangling, this would cause a linker error when trying to link both modules. 

**Solution: Name Mangling**

The compiler automatically mangles function names based on their source module:
- `add` from `math.ts` becomes `math_ts_add`
- `add` from `matrix.ts` becomes `matrix_ts_add`

When you import and use these functions, the compiler tracks the mapping:
```typescript
import { add as mathAdd } from './math';      // mathAdd -> math_ts_add
import { add as matrixAdd } from './matrix';  // matrixAdd -> matrix_ts_add

const result1 = mathAdd(5, 3);     // Calls @math_ts_add
const result2 = matrixAdd(8);      // Calls @matrix_ts_add
```

## How to Compile

### Step 1: Compile Each File

```bash
# Compile math module
compiler examples/math.ts -o math.ll

# Compile matrix module
compiler examples/matrix.ts -o matrix.ll

# Compile main program  
compiler examples/main.ts -o main.ll
```

### Step 2: Link the Modules

```bash
# Using llvm-link
llvm-link math.ll matrix.ll main.ll -o combined.ll

# Or compile to object files and link with clang
llc -filetype=obj math.ll -o math.o
llc -filetype=obj matrix.ll -o matrix.o
llc -filetype=obj main.ll -o main.o
clang math.o matrix.o main.o -o myprogram
./myprogram
```

## Expected Output with Name Mangling

Each module generates LLVM IR. Notice how function names are mangled to avoid collisions:

**math.ll** (functions prefixed with `math_ts_`):
```llvm
define i32 @math_ts_add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}

define i32 @math_ts_multiply(i32 %a, i32 %b) {
entry:
  %product = mul i32 %a, %b
  ret i32 %product
}

define i32 @math_ts_subtract(i32 %a, i32 %b) {
entry:
  %diff = sub i32 %a, %b
  ret i32 %diff
}
```

**matrix.ll** (functions prefixed with `matrix_ts_`):
```llvm
define i32 @matrix_ts_add(i32 %scale) {
entry:
  %result = mul i32 %scale, i32 2
  ret i32 %result
}

define i32 @matrix_ts_transpose() {
entry:
  ret i32 1
}
```

**main.ll** (forward declarations use mangled names):
```llvm
; Forward declarations with mangled names
declare i32 @math_ts_add(i32, i32)
declare i32 @matrix_ts_add(i32)
declare i32 @math_ts_multiply(i32, i32)

define i32 @main() {
entry:
  ; Call math_ts_add with alias mathAdd
  %sum = call i32 @math_ts_add(i32 5, i32 3)
  
  ; Call matrix_ts_add with alias matrixAdd
  %matScale = call i32 @matrix_ts_add(i32 %sum)
  
  ; Call math_ts_multiply
  %product = call i32 @math_ts_multiply(i32 %matScale, i32 2)
  
  ret i32 %product
}
```

**combined.ll** (after linking):
```llvm
define i32 @math_ts_add(i32 %a, i32 %b) {
entry:
  %sum = add i32 %a, %b
  ret i32 %sum
}

define i32 @matrix_ts_add(i32 %scale) {
entry:
  %result = mul i32 %scale, i32 2
  ret i32 %result
}

define i32 @main() {
entry:
  %sum = call i32 @math_ts_add(i32 5, i32 3)
  %matScale = call i32 @matrix_ts_add(i32 %sum)
  %product = call i32 @math_ts_multiply(i32 %matScale, i32 2)
  ret i32 %product
}
```

## Key Concepts

1. **Forward Declarations**: When main.ts imports from math.ts, the compiler emits `declare` statements so it knows these functions exist elsewhere.

2. **Separate Compilation**: Each file compiles independently to its own IR module.

3. **Linking**: The LLVM linker (`llvm-link`) or system linker (`clang`) combines the modules and resolves external references.

4. **No Runtime Overhead**: Unlike some languages, there's no runtime import resolution - everything is statically linked at compile time.

## Next Steps

To make this production-ready:

1. **Export Tracking**: Implement an export statement plugin to mark which symbols should be visible across modules.

2. **Type Metadata**: Generate `.d.ll` files with type information so the compiler can validate function signatures across modules.

3. **Circular Dependency Detection**: Prevent circular imports which would cause linker errors.

4. **Build System Integration**: Create a package manager or build system that automatically handles:
   - Dependency resolution
   - Compilation order
   - Caching
   - Incremental compilation
