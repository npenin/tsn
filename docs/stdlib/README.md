# Standard Library Integration - C Library Functions

This document explains how to use C standard library functions in your TypeScript code that compiles to LLVM.

## Overview

The compiler supports importing C library functions through the special `std:libc` module. These functions are declared as external symbols and linked against the system's C library at compile time.

## Quick Start

```typescript
import { printf, malloc, free } from 'std:libc';

function main(): i32 {
    printf("Hello, World!\n");
    
    let ptr = malloc(100);
    printf("Allocated memory at: %p\n", ptr);
    free(ptr);
    
    return 0;
}
```

Compile and run:
```bash
# Compile to LLVM IR
compiler examples/hello-libc.ts -o hello.ll

# Compile to executable (links against libc automatically)
llc hello.ll -filetype=obj -o hello.o
clang hello.o -o hello

# Or use the compiler's native target
compiler examples/hello-libc.ts -t x64 -o hello
./hello
```

Executable targets use the system `libc` by default. On Linux, select musl
instead with `--runtime musl` (requires `musl-gcc`):

```bash
compiler examples/hello-libc.ts -t x64 --runtime musl -o hello
```

The same choice can be set in `compiler.config.json`:

```json
{
  "compiler": {
    "runtime": "musl"
  }
}
```

Set `runtime` to `libc` or `musl`. The runtime option affects native executable
linking; LLVM IR output remains target-neutral.

## Available Functions

### Console I/O

| Function | Signature | Description |
|----------|-----------|-------------|
| `printf` | `(format: string, ...args: any[]) => i32` | Print formatted output to stdout |
| `puts` | `(s: string) => i32` | Print string with newline |
| `putchar` | `(c: i32) => i32` | Print single character |

**Example:**
```typescript
import { printf, puts } from 'std:libc';

printf("Number: %d, String: %s\n", 42, "hello");
puts("This adds a newline automatically");
```

### File Operations

| Function | Signature | Description |
|----------|-----------|-------------|
| `fopen` | `(filename: string, mode: string) => ptr` | Open a file |
| `fclose` | `(stream: ptr) => i32` | Close a file |
| `fread` | `(ptr: ptr, size: i32, nmemb: i32, stream: ptr) => i32` | Read from file |
| `fwrite` | `(ptr: ptr, size: i32, nmemb: i32, stream: ptr) => i32` | Write to file |
| `fputs` | `(s: string, stream: ptr) => i32` | Write string to file |
| `fgets` | `(s: ptr, size: i32, stream: ptr) => ptr` | Read line from file |

**File modes:**
- `"r"` - Read only
- `"w"` - Write (creates/truncates)
- `"a"` - Append
- `"r+"` - Read and write
- `"w+"` - Read and write (creates/truncates)

**Example:**
```typescript
import { fopen, fputs, fclose, printf } from 'std:libc';

function writeFile(): i32 {
    let file = fopen("output.txt", "w");
    if (file == 0) {
        printf("Error opening file\n");
        return 1;
    }
    
    fputs("Hello, file!\n", file);
    fputs("Second line\n", file);
    
    fclose(file);
    return 0;
}
```

### Standard Streams

| Constant | Type | Description |
|----------|------|-------------|
| `stdin` | `ptr` | Standard input stream |
| `stdout` | `ptr` | Standard output stream |
| `stderr` | `ptr` | Standard error stream |

**Example:**
```typescript
import { fgets, fputs, stdin, stdout, stderr } from 'std:libc';

// Read from stdin
let buffer: ptr = malloc(256);
fgets(buffer, 256, stdin);

// Write to stdout
fputs("Normal output\n", stdout);

// Write to stderr
fputs("Error message\n", stderr);
```

### Input Functions

| Function | Signature | Description |
|----------|-----------|-------------|
| `getchar` | `() => i32` | Read character from stdin |
| `scanf` | `(format: string, ...args: ptr[]) => i32` | Read formatted input |

**Example:**
```typescript
import { getchar, scanf, printf } from 'std:libc';

// Read a character
let ch: i32 = getchar();
printf("You typed: %c\n", ch);

// Read formatted input
let num: ptr = malloc(4);
printf("Enter a number: ");
scanf("%d", num);
```

### Memory Management

| Function | Signature | Description |
|----------|-----------|-------------|
| `malloc` | `(size: i32) => ptr` | Allocate memory |
| `calloc` | `(nmemb: i32, size: i32) => ptr` | Allocate zeroed memory |
| `realloc` | `(ptr: ptr, size: i32) => ptr` | Resize allocated memory |
| `free` | `(ptr: ptr) => void` | Free allocated memory |

**Example:**
```typescript
import { malloc, calloc, realloc, free, printf } from 'std:libc';

function memoryExample(): void {
    // Allocate 100 bytes
    let buffer = malloc(100);
    printf("Allocated at: %p\n", buffer);
    
    // Allocate array of 10 integers (zeroed)
    let array = calloc(10, 4);  // 10 elements, 4 bytes each
    
    // Resize buffer to 200 bytes
    buffer = realloc(buffer, 200);
    
    // Clean up
    free(buffer);
    free(array);
}
```

### String Operations

| Function | Signature | Description |
|----------|-----------|-------------|
| `strlen` | `(s: string) => i32` | Get string length |
| `strcpy` | `(dest: ptr, src: string) => ptr` | Copy string |
| `strcat` | `(dest: ptr, src: string) => ptr` | Concatenate strings |
| `strcmp` | `(s1: string, s2: string) => i32` | Compare strings |

**Example:**
```typescript
import { strlen, strcpy, strcmp, printf, malloc } from 'std:libc';

let str: string = "Hello";
let len: i32 = strlen(str);
printf("Length: %d\n", len);

// Copy string
let buffer = malloc(100);
strcpy(buffer, "Hello, World!");

// Compare strings
let result: i32 = strcmp("abc", "abc");  // Returns 0 if equal
```

### Process Control

| Function | Signature | Description |
|----------|-----------|-------------|
| `exit` | `(status: i32) => void` | Exit program with status code |
| `abort` | `() => void` | Terminate program abnormally |

**Example:**
```typescript
import { exit, printf } from 'std:libc';

function checkError(condition: i32): void {
    if (condition == 0) {
        printf("Fatal error!\n");
        exit(1);  // Exit with error code
    }
}
```

### Math Functions

| Function | Signature | Description |
|----------|-----------|-------------|
| `sqrt` | `(x: f64) => f64` | Square root |
| `pow` | `(x: f64, y: f64) => f64` | Power (x^y) |
| `sin` | `(x: f64) => f64` | Sine |
| `cos` | `(x: f64) => f64` | Cosine |
| `abs` | `(n: i32) => i32` | Absolute value |

**Example:**
```typescript
import { sqrt, pow, sin, cos, printf } from 'std:libc';

function mathDemo(): void {
    let x: f64 = 16.0;
    let root: f64 = sqrt(x);
    printf("sqrt(16) = %f\n", root);
    
    let power: f64 = pow(2.0, 8.0);
    printf("2^8 = %f\n", power);
}
```

## Complete Example: File I/O Program

```typescript
import { printf, fopen, fclose, fprintf, fgets, malloc, free, strcmp } from 'std:libc';

function writeAndReadFile(): i32 {
    // Write to file
    let file = fopen("data.txt", "w");
    if (file == 0) {
        printf("Error: Could not open file for writing\n");
        return 1;
    }
    
    fprintf(file, "Line 1: Hello\n");
    fprintf(file, "Line 2: World\n");
    fprintf(file, "Line 3: Goodbye\n");
    fclose(file);
    
    printf("File written successfully\n");
    
    // Read from file
    file = fopen("data.txt", "r");
    if (file == 0) {
        printf("Error: Could not open file for reading\n");
        return 1;
    }
    
    let buffer = malloc(256);
    printf("\nFile contents:\n");
    
    while (fgets(buffer, 256, file) != 0) {
        printf("%s", buffer);
    }
    
    fclose(file);
    free(buffer);
    
    return 0;
}

function main(): i32 {
    return writeAndReadFile();
}
```

## How It Works

### 1. Import Declaration

When you write:
```typescript
import { printf, malloc } from 'std:libc';
```

The compiler recognizes `std:libc` as a standard library module.

### 2. LLVM Declaration Generation

The compiler generates external declarations:
```llvm
declare i32 @printf(i8*, ...)
declare i8* @malloc(i32)
```

### 3. Function Call Translation

Your TypeScript call:
```typescript
printf("Value: %d\n", 42);
```

Becomes LLVM IR:
```llvm
%1 = call i32 (i8*, ...) @printf(i8* getelementptr inbounds ([12 x i8], [12 x i8]* @.str.0, i32 0, i32 0), i32 42)
```

### 4. Linking

At link time, these external symbols are resolved against libc:
```bash
clang output.o -o program  # Automatically links with libc
```

## Type Mappings

| TypeScript Type | LLVM Type | C Type |
|-----------------|-----------|--------|
| `i32` | `i32` | `int` |
| `f64` | `double` | `double` |
| `string` | `i8*` | `const char*` |
| `ptr` | `i8*` | `void*` |
| `void` | `void` | `void` |

## Best Practices

1. **Always check return values**:
   ```typescript
   let file = fopen("data.txt", "r");
   if (file == 0) {
       printf("Error opening file\n");
       return 1;
   }
   ```

2. **Free allocated memory**:
   ```typescript
   let ptr = malloc(100);
   // ... use ptr ...
   free(ptr);  // Don't forget!
   ```

3. **Close opened files**:
   ```typescript
   let file = fopen("data.txt", "r");
   // ... read from file ...
   fclose(file);  // Always close!
   ```

4. **Use appropriate format specifiers**:
   - `%d` - integers (i32)
   - `%f` - floating point (f64)
   - `%s` - strings
   - `%p` - pointers
   - `%c` - characters

## Limitations

1. **Variadic functions**: Functions like `printf` and `scanf` use variadic arguments (`...`). The compiler must handle these specially.

2. **Pointer arithmetic**: Direct pointer manipulation requires careful type management.

3. **Struct support**: C structs are not yet fully supported - use pointers and manual layout.

## Future Extensions

Planned additions to the standard library:

- `std:math` - Extended math functions (trigonometry, logarithms, etc.)
- `std:string` - High-level string manipulation
- `std:file` - Higher-level file I/O wrappers
- `std:time` - Time and date functions
- `std:network` - Socket programming (POSIX sockets)

## Troubleshooting

### "Undefined reference to printf"

Solution: Make sure you're linking with libc:
```bash
clang output.o -o program  # This links libc by default
```

### "Type mismatch" errors

Solution: Check that you're using the correct types. Remember `string` maps to `i8*` in LLVM.

### Segmentation fault

Common causes:
- Using freed memory
- Writing beyond allocated buffer size
- Dereferencing null pointers (0)
- Not null-terminating strings

## Additional Resources

- [C Standard Library Reference](https://en.cppreference.com/w/c)
- [LLVM Language Reference](https://llvm.org/docs/LangRef.html)
- See `stdlib/libc.ts` for full type declarations
