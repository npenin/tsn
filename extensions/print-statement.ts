/**
 * Example custom statement extension.
 * 
 * This demonstrates how to create a custom statement plugin
 * that integrates with the compiler's plugin system.
 * 
 * Adds a "print" statement: print expression;
 * 
 * Usage:
 *   compiler input.src -e ./extensions/print-statement.js
 */

import type { IRBlock } from '../src/llvm-adapter/ir.js';
import type { StringCursor } from '../src/parser/parser.js';
import type { Compiler, StatementPlugin } from '../src/compiler/compiler.js';
import type { Statement, ExpressionStatement } from '../src/compiler/types.js';
import { nextSSA } from '../src/llvm-adapter/ssa.js';
import type { Expressions } from '../src/parser/expressions/expression.js';
import type { CodeGenContext } from '../src/compiler/extensions.js';

/**
 * Print statement AST node.
 */
interface PrintStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customType: 'print';
    readonly expression: Expressions;
}

/**
 * Print statement plugin.
 * Syntax: print expression;
 */
export class PrintStatementPlugin implements StatementPlugin
{
    readonly metadata = {
        name: 'print-statement',
        version: '1.0.0',
        description: 'Print statement for debugging',
        author: 'Example'
    };

    canParse(source: StringCursor): boolean
    {
        const src = source.freeze();
        src.skipWhitespace();
        return src.read('print ');
    }

    parse(source: StringCursor, compiler: Compiler): PrintStatement
    {
        source.skipWhitespace();

        if (!source.read('print'))
        {
            throw new Error(`Expected 'print' at ${source.getReadableOffset()}`);
        }

        source.skipWhitespace();

        const expression = compiler.parseExpression(source);
        if (!expression)
        {
            throw new Error(`Expected expression after 'print' at ${source.getReadableOffset()}`);
        }

        source.skipWhitespace();

        if (!source.read(';'))
        {
            throw new Error(`Expected ';' at ${source.getReadableOffset()}`);
        }

        return {
            statementKind: 'custom',
            customType: 'print',
            expression
        };
    }

    canEmit(statement: Statement, compiler: Compiler): boolean
    {
        return statement.statementKind === 'custom' &&
            (statement as any).customType === 'print';
    }

    emit(statement: Statement, context: CodeGenContext): void
    {
        const printStmt = statement as PrintStatement;
        const value = context.emitExpression(printStmt.expression);

        if (value === undefined) return;

        const type = printStmt.expression.llvmType ?? 'i32';

        // Call printf (assuming it's linked)
        // For i32, use %d format
        if (type === 'i32' || type === 'i64')
        {
            context.currentBlock.emit(`call i32 (i8*, ...) @printf(i8* getelementptr ([4 x i8], [4 x i8]* @.str.int, i32 0, i32 0), ${type} ${value})`);
        } else if (type === 'float' || type === 'double')
        {
            // Convert float to double for printf
            const doubleVal = type === 'float' ? nextSSA() : value;
            if (type === 'float')
            {
                context.currentBlock.emit(`${doubleVal} = fpext float ${value} to double`);
            }
            context.currentBlock.emit(`call i32 (i8*, ...) @printf(i8* getelementptr ([4 x i8], [4 x i8]* @.str.float, i32 0, i32 0), double ${doubleVal})`);
        }
    }

    /**
     * Get required global declarations for printf support.
     */
    getGlobalDeclarations(): string[]
    {
        return [
            '@.str.int = private constant [4 x i8] c"%d\\0A\\00"',
            '@.str.float = private constant [4 x i8] c"%f\\0A\\00"',
            'declare i32 @printf(i8*, ...)'
        ];
    }
}

// Export for dynamic loading
export const extension = new PrintStatementPlugin();
export default PrintStatementPlugin;
