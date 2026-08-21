# Unified Operator Plugin System

## Overview

The operator plugin system allows you to implement **a single class per operator** that handles all compilation phases:
- **Parsing**: Recognizes the operator syntax
- **Code Generation**: Emits LLVM IR (or other target code)
- **Type Inference**: Infers result types from operands
- **Semantic Analysis**: Optional custom semantic checks

## Base Classes

### `InfixOperatorPlugin<TType>` - Binary Operators

For operators like `+`, `-`, `*`, `/`, `**`, etc.

```typescript
import { InfixOperatorPlugin } from './compiler/plugins/operators/operator-base.js';

export class PowerOperatorPlugin extends InfixOperatorPlugin<LLVMType>
{
    constructor()
    {
        super('**', 30, 'right'); // operator, precedence, associativity
    }

    emit(expression, context): string | undefined
    {
        const left = context.emitExpression(expression.left);
        const right = context.emitExpression(expression.right);
        const ssa = context.nextSSA();
        context.currentBlock!.emit(`${ssa} = call i32 @pow(i32 ${left}, i32 ${right})`);
        return ssa;
    }

    // Optional: override type inference
    inferType(expression, context): CompilerType<LLVMType> | undefined
    {
        return context.getType(expression.left);
    }
}
```

### `PrefixOperatorPlugin<TType>` - Prefix Unary Operators

For operators like `-x`, `!x`, `~x`, `++x`, etc.

```typescript
import { PrefixOperatorPlugin } from './compiler/plugins/operators/operator-base.js';

export class LogicalNotOperatorPlugin extends PrefixOperatorPlugin<LLVMType>
{
    constructor()
    {
        super('!'); // operator symbol
    }

    emit(expression, context): string | undefined
    {
        const operand = context.emitExpression(expression.operand);
        const ssa = context.nextSSA();
        context.currentBlock!.emit(`${ssa} = xor i1 ${operand}, true`);
        return ssa;
    }

    inferType(expression, context): CompilerType<LLVMType>
    {
        return BuiltinTypes.bool;
    }
}
```

### `SuffixOperatorPlugin<TType>` - Postfix Unary Operators

For operators like `x++`, `x--`, etc.

```typescript
import { SuffixOperatorPlugin } from './compiler/plugins/operators/operator-base.js';

export class PostIncrementOperatorPlugin extends SuffixOperatorPlugin<LLVMType>
{
    constructor()
    {
        super('++');
    }

    emit(expression, context): string | undefined
    {
        const operand = context.emitExpression(expression.operand);
        const ssa = context.nextSSA();
        context.currentBlock!.emit(`${ssa} = add i32 ${operand}, 1`);
        return ssa;
    }
}
```

## How It Works

### Automatic Phase Detection

The base classes implement all required plugin interfaces:
- `ParserPlugin` - for parsing
- `EmitPlugin` - for code generation  
- `ASTWalkerPlugin` - for semantic analysis

When `handle()` is called, the plugin automatically detects which phase is running by checking the context:

```typescript
handle(expression, context, composer)
{
    if ('emitExpression' in context)
    {
        // Code generation phase
        return this.emit(expression, context);
    }
    else
    {
        // Semantic analysis phase
        this.walk(expression, context, composer);
    }
}
```

### Registration

When you register a plugin, it's automatically added to **all relevant registries**:

```typescript
const loader = new ExtensionLoader(parser);
loader.registerPlugin(new PowerOperatorPlugin());

// This single call registers the plugin in:
// - parser.plugins (for parsing)
// - emitPlugins (for code generation)
// - astWalkers (for semantic analysis)
```

## Methods to Override

### Required: `emit(expression, context)`

Generates code for this operator.

**Parameters:**
- `expression`: The AST node (BinaryExpression or UnaryExpression)
- `context`: CodeGenContext with emit methods

**Returns:** SSA register name or undefined

### Optional: `walk(expression, context, composer)`

Performs semantic analysis. The default implementation:
1. Walks operands (left/right or operand)
2. Calls `inferType()` to determine result type
3. Sets the type on the expression

Override if you need custom semantic checks beyond type inference.

### Optional: `inferType(expression, context, composer)`

Infers the result type of the operator.

**Default behavior:**
- **Infix**: Returns `leftType ?? rightType`
- **Prefix/Suffix**: Returns `operandType`

**Override** to implement operator-specific type rules:

```typescript
inferType(expression, context): CompilerType<LLVMType>
{
    // Comparison operators always return bool
    return BuiltinTypes.bool;
}
```

## Complete Example

```typescript
import { InfixOperatorPlugin } from './compiler/plugins/operators/operator-base.js';
import type { BinaryExpression } from './parser/expressions/binary-expression.js';
import type { ExpressionLite } from './parser/expressions/expression.js';
import type { CodeGenContext } from './shared/CodeGenContext.js';
import type { ISemanticContext } from './shared/ISemanticContext.js';
import type { CompilerType } from './parser/types.js';
import type { LLVMType } from './llvm-adapter/ir.js';
import { BuiltinTypes } from './parser/types.js';

/**
 * Modulo operator (%)
 * - Parsing: recognizes `a % b`
 * - Emission: emits LLVM srem instruction
 * - Type inference: returns numeric type of operands
 */
export class ModuloOperatorPlugin extends InfixOperatorPlugin<LLVMType>
{
    constructor()
    {
        super('%', 20, 'left'); // Same precedence as multiplication
    }

    emit(
        expression: BinaryExpression<ExpressionLite>,
        context: CodeGenContext<unknown, unknown, LLVMType>
    ): string | undefined
    {
        const left = context.emitExpression(expression.left);
        const right = context.emitExpression(expression.right);
        
        if (!left || !right) return undefined;

        const type = context.getType(expression)?.internalType ?? 'i32';
        const ssa = context.nextSSA();

        context.currentBlock!.emit(`${ssa} = srem ${type} ${left}, ${right}`);
        return ssa;
    }

    inferType(
        expression: BinaryExpression<ExpressionLite>,
        context: ISemanticContext<LLVMType>
    ): CompilerType<LLVMType> | undefined
    {
        const leftType = context.getType(expression.left);
        const rightType = context.getType(expression.right);

        // Promote to larger type if needed
        if (leftType?.internalType === 'i64' || rightType?.internalType === 'i64')
            return BuiltinTypes.i64;
        
        return leftType ?? rightType ?? BuiltinTypes.i32;
    }
}
```

## Benefits

1. **Single Source of Truth**: All operator behavior in one class
2. **Automatic Registration**: One `registerPlugin()` call covers all phases
3. **Type Safety**: TypeScript enforces correct signatures
4. **Extensible**: Can delegate to sub-plugins if needed
5. **No Boilerplate**: Default implementations for common patterns

## Migration Guide

**Old approach** (separate plugins):
```typescript
// Parsing
class AdditionOperatorPlugin extends InfixPlugin { }

// Emission
class AdditionEmitPlugin implements LLVMEmitPlugin { }// Type inference
class TypeInferenceBinaryExpressionWalkerPlugin implements ASTWalkerPlugin { }

// Manual registration
parser.registerPlugin(new AdditionOperatorPlugin());
emitPlugins.registerPlugin(new AdditionEmitPlugin());
astWalkers.registerPlugin(new TypeInferenceBinaryExpressionWalkerPlugin());
```

**New approach** (unified plugin):
```typescript
class AdditionOperatorPlugin extends InfixOperatorPlugin
{
    constructor() { super('+', 10, 'left'); }
    
    emit(expression, context) { /* code generation */ }
    
    inferType(expression, context) { /* type inference */ }
}

// Automatic registration in all phases
loader.registerPlugin(new AdditionOperatorPlugin());
```

## Advanced: Delegation Pattern

For complex operators, you can still delegate to sub-plugins:

```typescript
export class ComplexOperatorPlugin extends InfixOperatorPlugin<LLVMType>
{
    private typeChecker = new MyCustomTypeChecker();
    private codeOptimizer = new MyCodeOptimizer();

    emit(expression, context)
    {
        const optimized = this.codeOptimizer.optimize(expression);
        return this.generateCode(optimized, context);
    }

    walk(expression, context, composer)
    {
        this.typeChecker.validate(expression, context);
        super.walk(expression, context, composer); // Call default behavior
    }
}
```
