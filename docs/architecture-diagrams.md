# Architecture Diagrams

## Before Refactoring: Tightly Coupled

```
┌─────────────────────────────────────────────────────────────────┐
│                        COMPILER CORE                            │
│                     (LLVM-Specific)                             │
│                                                                 │
│  ├─ Parser                                                      │
│  ├─ Semantic Analysis                                           │
│  ├─ Types (with llvmType field)                               │
│  ├─ Statement Plugins (import IRBlock, IRModule)               │
│  ├─ Operator Plugins (LLVM code generation)                    │
│  └─ Code Generation (CodeGenContextImpl extends LLVM context)  │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                            ⬇
                    LLVM IR OUTPUT
                            ⬇
                 Traditional LLVM Toolchain
```

**Problems:**
- ❌ Adding WebAssembly backend requires modifying core compiler
- ❌ New generators must import LLVM types
- ❌ Statement plugins are LLVM-specific
- ❌ No clean separation of concerns
- ❌ Hard to test generators independently

---

## After Refactoring: Pluggable Generators

```
┌──────────────────────────────────────────────────────────────┐
│        COMPILER CORE (Generator-Agnostic)                    │
│                                                              │
│  ├─ Parser (expression parsing only)                        │
│  ├─ Semantic Analysis Framework                             │
│  ├─ Types (CompilerType with optional llvmType)             │
│  ├─ CodeGenerator Plugin Interface                          │
│  └─ CodeGenContext Interface                                │
│                                                              │
│  ✓ NO LLVM imports                                          │
│  ✓ NO IR builders                                           │
│  ✓ NO backend-specific code                                │
└──────────────────────────────────────────────────────────────┘
         ⬆                    ⬆                    ⬆
         │                    │                    │
    Generates             Generates             Generates
      for                   for                   for
    LLVM                  WAT                    X64
         │                    │                    │
┌────────▼────────┐ ┌────────▼────────┐ ┌────────▼────────┐
│ LLVM Generator  │ │ WAT Generator   │ │ X64 Generator   │
│ Extension       │ │ Extension       │ │ Extension       │
│                 │ │ (Future)        │ │ (Future)        │
│ ├─ LLVMContext  │ │ ├─ WasmContext  │ │ ├─ X64Context   │
│ ├─ Statements   │ │ ├─ Statements   │ │ ├─ Statements   │
│ ├─ Operators    │ │ ├─ Operators    │ │ ├─ Operators    │
│ └─ Analyzers    │ │ └─ Analyzers    │ │ └─ Analyzers    │
└────────────────┘ └────────────────┘ └────────────────┘
         ⬇                  ⬇                   ⬇
      LLVM IR            WAT Format          x64 ASM
```

**Benefits:**
- ✅ Adding new backend requires no core changes
- ✅ Each generator is self-contained
- ✅ Plugins can specialize for each target
- ✅ Clean separation of concerns
- ✅ Generators can be tested independently
- ✅ Type-safe: each context knows its IR

---

## Data Flow: Compilation Pipeline

### Old (LLVM-Specific)

```
Source Code
    ⬇
[Parser] (uses expression plugins)
    ⬇
AST (Expressions + Statements)
    ⬇
[Semantic Analysis] (all built-in)
    ⬇
Type-Checked AST
    ⬇
[LLVM Code Generation] (hardcoded)
    ├─ LLVMExpressionVisitor
    ├─ LLVMStatementVisitor
    └─ IRModule/IRBlock builders
    ⬇
LLVM IR Text
```

### New (Generator-Agnostic)

```
Source Code
    ⬇
[Parser] (uses expression plugins)
    ⬇
AST (Expressions + Statements)
    ⬇
[Semantic Analysis] (via registered analyzers)
    ⬇
Type-Checked AST
    ⬇
[Code Generator Registry] ← SELECT BASED ON TARGET
    ⬇
[Code Generator Plugin]
├─ Create Context (generator-specific)
├─ Register Plugins (if generator-specific)
├─ Emit Code (via context)
└─ Return Output (format depends on generator)
    ⬇
LLVM IR / WAT / x64 Assembly / ...
```

---

## Plugin Registration Flow

### Before
```
main.ts
    ⬇
[Load Core Extensions]
    ├─ Base expressions
    ├─ Built-in operators
    ├─ Built-in statements
    ├─ Semantic analyzers
    └─ LLVM code generation (hardcoded)
    ⬇
[Create Compiler]
    ⬇
[Compile]
```

### After
```
main.ts
    ⬇
[Select Target]
    ⬇
[Load Core Extensions]
    ├─ Base expressions
    ├─ Semantic analyzers
    └─ [SKIP backend details]
    ⬇
[Load Generator Plugin for Target]
    ├─ LLVM:
    │  ├─ LLVMCodeGenerator
    │  ├─ Statement plugins
    │  └─ Operator plugins
    │
    ├─ WebAssembly:
    │  ├─ WasmCodeGenerator
    │  ├─ (shared) Statement plugins
    │  └─ (shared or wasm-specific) Operators
    │
    └─ X64:
       ├─ X64CodeGenerator
       ├─ (shared or x64-specific) Statements
       └─ (x64-specific) Operators
    ⬇
[Create Compiler with Target]
    ⬇
[Compile]
```

---

## Type System Architecture

### CompilerType Hierarchy

```
┌──────────────────────────────────────────┐
│          CompilerType (Interface)        │
│  ├─ kind: TypeKind                      │
│  ├─ name: string                        │
│  ├─ llvmType?: string  ← OPTIONAL      │
│  ├─ equals(other): boolean             │
│  └─ toString(): string                  │
└──────────────────────────────────────────┘
         ⬆              ⬆              ⬆
         │              │              │
    ┌────┴───────┐ ┌────┴───────┐ ┌────┴───────┐
    │ Primitive  │ │ Function   │ │ Reference  │
    │ Type       │ │ Type       │ │ Type       │
    │            │ │            │ │            │
    │ llvmType?: │ │ llvmType?: │ │ llvmType?: │
    │ string     │ │ string     │ │ string     │
    └────────────┘ └────────────┘ └────────────┘

Generator-Specific Extensions:

LLVM:               WebAssembly:        X64:
llvmType: "i32"    watType: "i32"      size: 32 bits
llvmType: "i64"    watType: "i64"      size: 64 bits
llvmType: "f32"    watType: "f32"      size: 32 bits
llvmType: "f64"    watType: "f64"      size: 64 bits
```

---

## Context Implementation Pattern

```
Generic Interface            Generator Implementation

CodeGenContext             LLVMCodeGenContextImpl
├─ target                  ├─ extends CodeGenContextImpl
├─ currentBlock             ├─ target = LLVM_IR
├─ emit()                   ├─ module: IRModule
├─ getTargetType()          ├─ emit(instruction: string)
├─ emitExpression()         ├─ getTargetType(): "i32" | "i64" | ...
└─ emitStatement()          └─ nextSSA(): "%0", "%1", ...

CodeGenContext             WasmCodeGenContextImpl
├─ target                  ├─ extends CodeGenContextImpl
├─ currentBlock             ├─ target = Web
├─ emit()                   ├─ module: WasmModule
├─ getTargetType()          ├─ emit(instruction: WasmInstr)
├─ emitExpression()         ├─ getTargetType(): "i32" | "f64" | ...
└─ emitStatement()          └─ nextSSA(): "$local.0", "$local.1", ...

CodeGenContext             X64CodeGenContextImpl
├─ target                  ├─ extends CodeGenContextImpl
├─ currentBlock             ├─ target = X64
├─ emit()                   ├─ module: X64Assembler
├─ getTargetType()          ├─ emit(instruction: AsmInstr)
├─ emitExpression()         ├─ getTargetType(): "rax" | "eax" | ...
└─ emitStatement()          └─ nextSSA(): "%r0", "%r1", ...
```

---

## Statement Plugin Architecture

### Shared (All Targets)

```
StatementPlugin
├─ parse(): Statement
├─ canEmit(): boolean
└─ emit(statement, context): void
  
Used by:
├─ VariableDeclarationPlugin
├─ FunctionDeclarationPlugin
├─ ImportDeclarationPlugin
└─ ... (reusable for all targets)
```

### Generator-Specific

```
LLVM Statements:
├─ IfStatementPlugin
│  └─ emit -> "br i1 %cond, label %then, label %else"
│
├─ WhileStatementPlugin  
│  └─ emit -> "br label %loop"
│
└─ ReturnStatementPlugin
   └─ emit -> "ret i32 %value"

WebAssembly Statements:
├─ IfStatementPlugin
│  └─ emit ->  "if (result i32)"
│
├─ WhileStatementPlugin
│  └─ emit -> "block ... loop ... br_if"
│
└─ ReturnStatementPlugin
   └─ emit -> "return"

X64 Statements:
├─ IfStatementPlugin
│  └─ emit -> "cmp rax, rbx\njne else_label"
│
├─ WhileStatementPlugin
│  └─ emit -> "loop_label: ... jnz loop_label"
│
└─ ReturnStatementPlugin
   └─ emit -> "ret"
```

---

## Compilation Targets Support

```
CompilationTarget ENUM
├─ LLVM_IR  ✅ Implemented
│   └─ LLVMCodeGenerator, LLVMContext
│
├─ Web      ⏳ Can be implemented
│   └─ WasmCodeGenerator, WasmContext
│
├─ X64      ⏳ Can be implemented  
│   └─ X64CodeGenerator, X64Context
│
└─ ARM64    ⏳ Can be implemented
    └─ Arm64CodeGenerator, Arm64Context
```

---

## Extension Loading Flow

```
┌─────────────────────────────────────────────────────────┐
│           Register Extension                           │
├─────────────────────────────────────────────────────────┤
│ 1. Load extension from file                            │
│    (dynamic import or require)                         │
│                                                        │
│ 2. Detect extension type                              │
│    ├─ ParserPlugin? → Parser.plugins.push()          │
│    ├─ SemanticAnalyzer? → registerSemanticAnalyzer() │
│    └─ CodeGenerator? → registerCodeGenerator()        │
│                                                        │
│ 3. Initialize extension                               │
│    ├─ Call initialize() if present                    │
│    └─ Register sub-plugins if any                     │
│                                                        │
│ 4. Ready for compilation                             │
└─────────────────────────────────────────────────────────┘
```

---

## See Also

- [Generator Architecture](./generator-architecture.md) - Detailed design
- [Creating a Generator](./docs/creating-a-generator.md) - Step-by-step guide
- `src/compiler/codegen/llvm-generator.ts` - Reference implementation

