/**
 * Example: Using C standard library functions from TypeScript
 * 
 * This file demonstrates how to use libc functions like printf, malloc, free, etc.
 * Compile with: compiler examples/hello-libc.ts -o hello
 * Run with: ./hello
 */
/// <reference path="../src/stdlib/number-brands.d.ts" />
/// <reference path="../src/stdlib/libc.d.ts" />

import { printf, malloc, free } from 'std:libc';

function main(): i32
{
    // Print to console
    printf("Hello from TypeScript compiled to LLVM!\n");

    // Allocate memory
    let size: i32 = 100 as i32;
    let buffer = malloc(size);

    // Use the buffer (in real code)
    printf("Allocated %d bytes at address %p\n", size, buffer);

    // Free memory
    free(buffer);

    printf("Memory freed successfully\n");

    return 0 as i32;
}
