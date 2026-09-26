/**
 * Pen Down Command Plugin for Turtle Graphics
 * 
 * Lowers the pen so the turtle starts drawing.
 * Syntax: pendown; or pd;
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { Parser, StringCursor } from '../../parser/parser.js';
import { voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { Statement } from '../../parser/statements/index.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { LLVMOutput } from '../../compiler/llvm/index.js';
import type { ParseContext, PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';

const token = new Token('pendown', ['pd']);

export interface PenDownStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-pendown';
}

export class PenDownCommandPlugin implements StatementPlugin<Located & PenDownStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
{
    public readonly pluginTypes = ['parser', 'emit', 'walker'] as const;

    initializeParser(parser: Parser<LLVMIRType>): void
    {
        token.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return token.can_parse(source) && context.currentMode === 'statements';
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>): PipelineRunResult<Located & PenDownStatement>
    {
        const start = source.getPosition();
        token.parse(source);
        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-pendown',
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is PenDownStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as PenDownStatement).customKind === 'turtle-pendown';
    }

    can_emit(statement: ExpressionLite | Statement): statement is PenDownStatement
    {
        return this.can_walk(statement);
    }

    walk(_: PenDownStatement, context: PipelineContext<any>)
    {
        return context;
    }

    emit(_statement: PenDownStatement, context: LLVMCodeGenContext): PipelineRunResult<LLVMOutput>
    {

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: {
                kind: 'var', name: 'turtle_pendown', type: {
                    kind: 'function', returnType: voidType, parameters: [
                    ]
                }
            },
            args: []
        });
        // context.currentBlock!.emit('call void @turtle_pendown()');
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
