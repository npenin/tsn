/**
 * TypeScript declarations for C standard library functions
 * These map directly to libc functions that will be linked at compile time
 *
 * Usage:
 *   import { printf, fopen, fclose } from 'std:libc';
 */
/**
 * Print formatted output to stdout
 * Maps to: int printf(const char *format, ...)
 */
export declare function printf(format: string, ...args: any[]): u32;
/**
 * Print formatted output to stderr
 * Maps to: int fprintf(FILE *stream, const char *format, ...)
 */
export declare function fprintf(stream: ptr, format: string, ...args: any[]): u32;
/**
 * Print string to stdout with newline
 * Maps to: int puts(const char *s)
 */
export declare function puts(s: string): u32;
/**
 * Print character to stdout
 * Maps to: int putchar(int c)
 */
export declare function putchar(c: u32): u32;
/**
 * Open a file
 * Maps to: FILE *fopen(const char *filename, const char *mode)
 * Modes: "r" (read), "w" (write), "a" (append), "r+" (read/write), etc.
 */
export declare function fopen(filename: string, mode: string): ptr;
/**
 * Close a file
 * Maps to: int fclose(FILE *stream)
 */
export declare function fclose(stream: ptr): u32;
/**
 * Read from a file
 * Maps to: size_t fread(void *ptr, size_t size, size_t nmemb, FILE *stream)
 */
export declare function fread(ptr: ptr, size: u32, nmemb: u32, stream: ptr): u32;
/**
 * Write to a file
 * Maps to: size_t fwrite(const void *ptr, size_t size, size_t nmemb, FILE *stream)
 */
export declare function fwrite(ptr: ptr, size: u32, nmemb: u32, stream: ptr): u32;
/**
 * Get a character from a file
 * Maps to: int fgetc(FILE *stream)
 */
export declare function fgetc(stream: ptr): u32;
/**
 * Put a character to a file
 * Maps to: int fputc(int c, FILE *stream)
 */
export declare function fputc(c: u32, stream: ptr): u32;
/**
 * Read a line from a file
 * Maps to: char *fgets(char *s, int size, FILE *stream)
 */
export declare function fgets(s: ptr, size: u32, stream: ptr): ptr;
/**
 * Write a string to a file
 * Maps to: int fputs(const char *s, FILE *stream)
 */
export declare function fputs(s: string, stream: ptr): u32;
/**
 * Standard input stream
 * Maps to: FILE *stdin
 */
export declare const stdin: ptr;
/**
 * Standard output stream
 * Maps to: FILE *stdout
 */
export declare const stdout: ptr;
/**
 * Standard error stream
 * Maps to: FILE *stderr
 */
export declare const stderr: ptr;
/**
 * Read a character from stdin
 * Maps to: int getchar(void)
 */
export declare function getchar(): u32;
/**
 * Read formatted input from stdin
 * Maps to: int scanf(const char *format, ...)
 */
export declare function scanf(format: string, ...args: ptr[]): u32;
/**
 * Read a line from stdin
 * Maps to: char *gets(char *s) - DEPRECATED, use fgets instead
 */
export declare function gets(s: ptr): ptr;
/**
 * Allocate memory
 * Maps to: void *malloc(size_t size)
 */
export declare function malloc(size: u32): ptr;
/**
 * Allocate and zero-initialize memory
 * Maps to: void *calloc(size_t nmemb, size_t size)
 */
export declare function calloc(nmemb: u32, size: u32): ptr;
/**
 * Reallocate memory
 * Maps to: void *realloc(void *ptr, size_t size)
 */
export declare function realloc(ptr: ptr, size: u32): ptr;
/**
 * Free allocated memory
 * Maps to: void free(void *ptr)
 */
export declare function free(ptr: ptr): void;
/**
 * Calculate string length
 * Maps to: size_t strlen(const char *s)
 */
export declare function strlen(s: string): u32;
export declare function strlen(s: ptr): u32;
/**
 * Copy memory area
 * Maps to: void *memcpy(void *dest, const void *src, size_t n)
 */
export declare function memcpy(dest: ptr, src: ptr, n: u32): ptr;
/**
 * Copy string
 * Maps to: char *strcpy(char *dest, const char *src)
 */
export declare function strcpy(dest: ptr, src: string): ptr;
/**
 * Concatenate strings
 * Maps to: char *strcat(char *dest, const char *src)
 */
export declare function strcat(dest: ptr, src: string): ptr;
/**
 * Compare strings
 * Maps to: int strcmp(const char *s1, const char *s2)
 */
export declare function strcmp(s1: string, s2: string): u32;
/**
 * Exit the program
 * Maps to: void exit(int status)
 */
export declare function exit(status: u32): void;
/**
 * Terminate abnormally
 * Maps to: void abort(void)
 */
export declare function abort(): void;
/**
 * Calculate square root
 * Maps to: double sqrt(double x)
 */
export declare function sqrt(x: f64): f64;
/**
 * Calculate power
 * Maps to: double pow(double x, double y)
 */
export declare function pow(x: f64, y: f64): f64;
/**
 * Calculate sine
 * Maps to: double sin(double x)
 */
export declare function sin(x: f64): f64;
/**
 * Calculate cosine
 * Maps to: double cos(double x)
 */
export declare function cos(x: f64): f64;
/**
 * Calculate absolute value
 * Maps to: int abs(int n)
 */
export declare function abs(n: u32): u32;
//# sourceMappingURL=libc.d.ts.map