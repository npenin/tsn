# LLVM Code Generation Visitor Pattern

This document describes the visitor-based architecture for generating LLVM IR code from AST nodes.

## Overview

The LLVM code generation system extends the **existing Expression Visitor Pattern** to generate LLVM IR code. This approach:

- **Reuses existing logic** - Leverages the battle-tested `ExpressionVisitor` dispatch mechanism
- **Adds LLVM generation** - Overrides visit methods to emit LLVM IR instead of transforming expressions
- **Maintains separation of concerns** - AST traversal is separate from code generation
- **Ensures consistency** - All expression types are handled uniformly
- **Simplifies maintenance** - One visitor pattern, one set of dispatch rules

## Architecture

### Core Components

The LLVM code generation uses the existing visitor pattern infrastructure through **composition**:

1. **Expression Visitor Base** (`src/parser/expressions/visitors/expression-visitor.ts`)
   - Existing visitor with dispatch logic for all expression types
   - Uses `accept()` methods on expression classes for double dispatch
   - Handles traversal and method routing

2. **LLVM Expression Visitor** (`llvm-expression-visitor.ts`)
   - **Implements** `ILLVMExpressionVisitor` interface
   - Delegates traversal to expression's `accept()` method
   - Each visit method generates LLVM IR instructions
   - Returns `LLVMExpressionResult` with value, type, and l-value information
   - Uses composition: expressions call `accept(this)` which dispatches to our visit methods

3. **Visitor Interfaces** (`llvm-visitor-interface.ts`)
   - `ILLVMExpressionVisitor` - Interface for expression code generation
   - `ILLVMStatementVisitor` - Interface for statement code generation
   - `LLVMCodeGenContext` - Context for managing code generation state

4. **LLVM Statement Visitor** (`llvm-statement-visitor.ts`)
   - Visits statement nodes and generates LLVM IR
   - Composes with `LLVMExpressionVisitor` for expression handling

5. **Context Implementation** (`llvm-context.ts`)
   - `LLVMCodeGenContextImpl` - Manages SSA registers, variables, labels, and emission

### How It Works

```
Expression AST Node
    ↓
Expression.accept(LLVMExpressionVisitor)  [double dispatch]
    ↓
LLVMExpressionVisitor.visitX()  [generates LLVM IR]
    ↓
context.emit("LLVM instruction")
    ↓
IRBlock collects instructions
```

The visitor pattern dispatch is **unchanged** - expressions call `accept(this)` on our visitor, which automatically routes to the correct `visitX()` method. We simply implement the interface and generate LLVM code as we visit.

## Usage

### Basic Expression Evaluation

```typescript
import { LLVMExpressionVisitor, createLLVMContext } from './compiler/codegen/index.js';
import { IRBlock } from './llvm-adapter/ir.js';

// Create a block to collect instructions
const block = new IRBlock();

// Create context
const context = createLLVMContext(block, false);

// Create visitor
const visitor = new LLVMExpressionVisitor();

// Visit an expression
const result = visitor.visit(expression, context);

console.log('Result:', result.value);      // e.g., "%1"
console.log('Type:', result.llvmType);     // e.g., "i32"
console.log('Generated code:', block.instructions);
```

### Statement Code Generation

```typescript
import { LLVMStatementVisitor, createLLVMContext } from './compiler/codegen/index.js';

const context = createLLVMContext(block, true); // debug mode
const visitor = new LLVMStatementVisitor();

// Visit a statement
const result = visitor.visit(statement, context);

if (result.hasTerminator) {
    console.log('Statement contains terminator (ret, br, etc.)');
}
```

### Complete Program Compilation

```typescript
import { Compiler } from './compiler/compiler.js';
import { LLVMStatementVisitor, createLLVMContext } from './compiler/codegen/index.js';
import { IRModule } from './llvm-adapter/ir.js';

// Parse the program
const compiler = new Compiler({ debug: true });
const program = compiler.parseProgram(sourceCode);

// Create LLVM module
const module = new IRModule();
const block = module.createBlock('module');

// Generate code using visitor
const context = createLLVMContext(block, true);
const visitor = new LLVMStatementVisitor();

for (const statement of program.statements) {
    visitor.visit(statement, context);
}

// Get the generated LLVM IR
const llvmIR = module.toString();
console.log(llvmIR);
```

### Expression Visitor Details

The `LLVMExpressionVisitor` **implements** `ILLVMExpressionVisitor` and works with the existing expression dispatch mechanism:

**How it works:**
1. Client calls `visitor.visit(expression, context)`
2. Visitor stores context
3. Visitor calls `expression.accept(this)` 
4. Expression automatically dispatches to correct `visitX()` method
5. Our visit method generates LLVM and returns `LLVMExpressionResult`

This pattern avoids code duplication - expression routing logic stays in one place (the expressions themselves via accept methods).

### Binary Expressions
Arithmetic: `+`, `-`, `*`, `/`, `%`
```typescript
// Input: a + b
// Output: %1 = add i32 %a, %b
```

Comparison: `==`, `!=`, `<`, `<=`, `>`, `>=`
```typescript
// Input: a < b
// Output: %1 = icmp slt i32 %a, %b  // returns i1
```

Logical: `&&`, `||`
```typescript
// Input: a && b
// Output: %1 = and i1 %a, %b
```

Bitwise: `&`, `|`, `^`, `<<`, `>>`
```typescript
// Input: a & b
// Output: %1 = and i32 %a, %b
```

### Unary Expressions
```typescript
// Input: -x
// Output: %1 = sub i32 0, %x

// Input: !x
// Output: %1 = xor i1 %x, true

// Input: ++x
// Output: 
//   %1 = add i32 %x, 1
//   store i32 %1, i32* %x.addr
```

### Constant Expressions
```typescript
// Integer: 42 -> "42", llvmType: "i32"
// Float: 3.14 -> "3.14", llvmType: "double"
// Boolean: true -> "true", llvmType: "i1"
// String: "hello" -> generates global constant + getelementptr
```

### Variable References (Parameters)
```typescript
// Input: variable reference "x"
// Output:
//   %1 = load i32, i32* %x.addr
// Result includes address for l-value semantics
```

### Assignment Expressions
```typescript
// Simple assignment: x = 5
// Output: store i32 5, i32* %x.addr

// Compound assignment: x += 5
// Output:
//   %1 = load i32, i32* %x.addr
//   %2 = add i32 %1, 5
//   store i32 %2, i32* %x.addr
```

### Ternary Expressions
```typescript
// Input: cond ? a : b
// Output:
//   br i1 %cond, label %then, label %else
// then:
//   ...compute a...
//   br label %end
// else:
//   ...compute b...
//   br label %end
// end:
//   %result = phi i32 [ %a, %then ], [ %b, %else ]
```

### Call Expressions
```typescript
// Input: foo(a, b)
// Output: %1 = call i32 @foo(i32 %a, i32 %b)
```

## Statement Visitor Details

The `LLVMStatementVisitor` handles all statement types:

### Variable Declarations
```typescript
// Input: let x: i32 = 42;
// Output:
//   %1 = alloca i32
//   store i32 42, i32* %1
// Context stores: x -> %1
```

### Function Declarations
```typescript
// Input: function add(a: i32, b: i32): i32 { return a + b; }
// Output:
// define i32 @add(i32 %a, i32 %b) {
// entry:
//   %a.addr = alloca i32
//   store i32 %a, i32* %a.addr
//   %b.addr = alloca i32
//   store i32 %b, i32* %b.addr
//   ...function body...
// }
```

### If Statements
```typescript
// Input: if (cond) { ... } else { ... }
// Output:
//   br i1 %cond, label %if.then, label %if.else
// if.then:
//   ...then branch...
//   br label %if.end
// if.else:
//   ...else branch...
//   br label %if.end
// if.end:
```

### While Loops
```typescript
// Input: while (cond) { ... }
// Output:
//   br label %while.cond
// while.cond:
//   ...evaluate condition...
//   br i1 %cond, label %while.body, label %while.end
// while.body:
//   ...loop body...
//   br label %while.cond
// while.end:
```

### For Loops
```typescript
// Input: for (init; cond; inc) { ... }
// Output:
//   ...init...
//   br label %for.cond
// for.cond:
//   ...evaluate condition...
//   br i1 %cond, label %for.body, label %for.end
// for.body:
//   ...loop body...
//   br label %for.inc
// for.inc:
//   ...increment...
//   br label %for.cond
// for.end:
```

### Return Statements
```typescript
// Input: return expr;
// Output:
//   ...evaluate expr...
//   ret i32 %expr_result
// Sets hasTerminator = true
```

## Context Management

The `LLVMCodeGenContext` manages:

1. **SSA Register Allocation**: `nextSSA()` generates unique register names
2. **Variable Mapping**: Maps variable names to their SSA registers/addresses
3. **Label Generation**: `nextLabel(prefix)` creates unique labels
4. **Type Information**: Tracks expression types for type checking
5. **Code Emission**: `emit(instruction)` writes to the current block

### Context Methods

```typescript
interface LLVMCodeGenContext {
    // Current block being generated
    readonly currentBlock: IRBlock;
    
    // Type conversion
    getTargetType(type: CompilerType): string;
    
    // Variable management
    getVariableSSA(name: string): string | undefined;
    setVariableSSA(name: string, ssa: string): void;
    
    // Code generation helpers
    nextSSA(): string;           // "%1", "%2", etc.
    nextLabel(prefix: string): string;  // "loop.0", "loop.1", etc.
    emit(instruction: string): void;
    
    // Type tracking
    getExpressionType(expr: any): CompilerType | undefined;
    setExpressionType(expr: any, type: CompilerType): void;
    
    // Debug mode
    readonly debug: boolean;
}
```

## Expression Results

`LLVMExpressionResult` contains:
- `value`: The LLVM register or constant (e.g., "%1", "42")
- `llvmType`: The LLVM type string (e.g., "i32", "i8*")
- `compilerType`: Optional high-level type information
- `isLValue`: Whether this can be assigned to
- `address`: If l-value, the memory address

## Statement Results

`LLVMStatementResult` contains:
- `hasTerminator`: Whether the statement contains `ret`, `br`, etc.
- `value`: Optional value for expression statements

## Extending the Visitors

### Adding a New Expression Type

1. Add the visit method to `ILLVMExpressionVisitor`
2. Implement the method in `LLVMExpressionVisitor`
3. Add a case in the `visit()` dispatcher

```typescript
visitMyExpression(expression: MyExpression, context: LLVMCodeGenContext): LLVMExpressionResult {
    // Generate LLVM IR for your expression
    const result = context.nextSSA();
    context.emit(`${result} = ...your LLVM instruction...`);
    return { value: result, llvmType: 'i32' };
}
```

### Adding a New Statement Type

Similar process for `ILLVMStatementVisitor` and `LLVMStatementVisitor`.

## Testing

The visitors can be tested independently:

```typescript
import { LLVMExpressionVisitor, createLLVMContext } from './codegen/index.js';
import { IRBlock } from './llvm-adapter/ir.js';
import { ConstantExpression } from './parser/expressions/constant-expression.js';

test('constant expression generates correct LLVM', () => {
    const expr = new ConstantExpression(42);
    const block = new IRBlock();
    const context = createLLVMContext(block, false);
    const visitor = new LLVMExpressionVisitor();
    
    const result = visitor.visitConstant(expr, context);
    
    expect(result.value).toBe('42');
    expect(result.llvmType).toBe('i32');
});
```

## Integration with Existing Compiler

The visitor system integrates with the existing compiler infrastructure:

1. The compiler parses source code into AST
2. Semantic analysis validates the AST
3. The visitor traverses the AST and generates LLVM IR
4. The IR can be optimized and compiled to machine code

See `llvm-visitor-examples.ts` for complete usage examples.

## Future Enhancements

- **Optimization passes**: Add visitors for IR optimization
- **Type inference**: Improve automatic type detection
- **Error recovery**: Better handling of invalid AST nodes
- **Source maps**: Track source locations for debugging
- **Incremental compilation**: Support for partial recompilation
