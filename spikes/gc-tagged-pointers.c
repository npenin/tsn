// Spike (VALUES_AND_GC.md, step 1): does bdwgc keep alive an object that is referenced ONLY by a tagged word
// (address + tag << 48, the layout of value.tsn)?
//
// Build bdwgc with and without the mask (the build without it is the control: tagged-only cases must die there):
//
//   cmake -S vendor/bdwgc -B $OUT/masked -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -Denable_threads=OFF \
//         -DCMAKE_C_FLAGS="-DPOINTER_MASK=0x0000FFFFFFFFFFFFULL"
//   cmake --build $OUT/masked --target gc
//   clang -O2 -Ivendor/bdwgc/include spikes/gc-tagged-pointers.c $OUT/masked/libgc.a -o $OUT/spike
//
// Every holder is checked after forced collections: a finalizer records the objects that were reclaimed.
#include <gc.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#define OBJECTS 200
#define NOINLINE __attribute__((noinline))

enum { HEAP_SLOT, STATIC_GLOBAL, STACK, REGISTER, CHAIN, GARBAGE, CASES };
static const char *names[CASES] = { "heap slot", "static global", "stack", "register", "chain through tagged links", "unreferenced (must die)" };
static int dead[CASES];

typedef struct Node { uint64_t next; uint64_t payload[3]; } Node;

static void finalized(void *object, void *which) { (void)object; dead[(intptr_t)which]++; }

// the only reference that escapes is the tagged word
static NOINLINE uint64_t make(int which, uint64_t tag, uint64_t next)
{
    Node *node = GC_MALLOC(sizeof(Node));
    node->next = next;
    GC_register_finalizer_no_order(node, finalized, (void *)(intptr_t)which, NULL, NULL);
    return (uint64_t)(uintptr_t)node + (tag << 48);
}

static uint64_t globals[OBJECTS];

// overwrites what earlier calls left on the stack, so a stale untagged copy cannot keep an object alive
static NOINLINE void scrub(void)
{
    volatile uint64_t junk[8192];
    for (int i = 0; i < 8192; i++)
        junk[i] = 0;
}

static NOINLINE void collect(void)
{
    for (int i = 0; i < 5; i++)
    {
        scrub();
        GC_gcollect();
        GC_invoke_finalizers();
        // churn: reclaimed cells get reused
        for (int j = 0; j < 20000; j++)
            (void)GC_MALLOC(sizeof(Node));
    }
}

static NOINLINE void fill(uint64_t *table, uint64_t *chain)
{
    static const uint64_t tags[] = { 3, 4, 5, 8 };
    uint64_t previous = 0;
    for (int i = 0; i < OBJECTS; i++)
    {
        table[i] = make(HEAP_SLOT, tags[i % 4], 0);
        globals[i] = make(STATIC_GLOBAL, tags[i % 4], 0);
        previous = make(CHAIN, 4, previous);
        (void)make(GARBAGE, 4, 0);
    }
    *chain = previous;
}

int main(void)
{
    GC_INIT();
    // the table itself is held by an ordinary pointer: its contents are the tagged words under test
    uint64_t *table = GC_MALLOC(OBJECTS * sizeof(uint64_t));
    uint64_t chainHead[1];
    volatile uint64_t onStack[OBJECTS];
    for (int i = 0; i < OBJECTS; i++)
        onStack[i] = make(STACK, 4, 0);
    fill(table, chainHead);

    // kept in a callee-saved register across the collections (there is no guarantee the compiler does so)
    register uint64_t held = make(REGISTER, 4, 0);
    __asm__ volatile("" : "+r"(held));
    collect();
    __asm__ volatile("" : "+r"(held));

    const int expected[CASES] = { OBJECTS, OBJECTS, OBJECTS, 1, OBJECTS, OBJECTS };
    int failures = 0;
    for (int which = 0; which < CASES; which++)
    {
        // a conservative collector may keep a few unreferenced objects by chance
        int ok = which == GARBAGE ? dead[which] >= expected[which] * 9 / 10 : dead[which] == 0;
        failures += !ok;
        printf("%-28s reclaimed %3d of %3d  %s\n", names[which], dead[which], expected[which], ok ? "ok" : "FAIL");
    }
    // keeps every holder live to the end
    if (table[0] == 1 || globals[0] == 1 || onStack[0] == 1 || chainHead[0] == 1 || held == 1)
        return 2;
    return failures != 0;
}
