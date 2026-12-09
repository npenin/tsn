// Sends the allocations of a compiled program to the bdwgc collector (see VALUES_AND_GC.md). The compiler renames
// `malloc`, `calloc`, `realloc`, `free` and `strdup` to these in the IR it generates, so libc keeps its own allocator.
// Sizes are 32 bit unsigned, as the compiler declares them.
#include <gc.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// The heap grows by as much as it holds before the next collection (the default is a third of it): a program that keeps a lot alive,
// as the compiler does, otherwise spends a third of its time marking. `GC_FREE_SPACE_DIVISOR` in the environment still decides.
__attribute__((constructor)) static void tsn_gc_start(void)
{
    GC_set_free_space_divisor(1);
    GC_INIT();
    // a program that allocates a lot starts with room for it: each collection marks everything alive, and the first ones come every few MB
    GC_expand_hp(256u * 1024 * 1024);
}

// GC_MALLOC returns cleared memory: it serves `malloc` and `calloc` alike
void *__tsn_malloc(uint32_t size) { return GC_MALLOC(size); }
// (byte buffers, the text of strings, hold no pointer: the collector is told not to look into them)
void *__tsn_calloc(uint32_t count, uint32_t size)
{
    if (size != 1)
        return GC_MALLOC((size_t)count * size);
    void *bytes = GC_MALLOC_ATOMIC(count ? count : 1);
    memset(bytes, 0, count ? count : 1);
    return bytes;
}
void *__tsn_realloc(void *pointer, uint32_t size) { return GC_REALLOC(pointer, size); }

void __tsn_free(void *pointer)
{
    // memory a libc function handed out is still libc's to free
    if (pointer && !GC_base(pointer))
        free(pointer);
    else
        GC_FREE(pointer);
}

char *__tsn_strdup(const char *text)
{
    size_t size = strlen(text) + 1;
    char *copy = GC_MALLOC_ATOMIC(size);
    memcpy(copy, text, size);
    return copy;
}
