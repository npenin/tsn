/**
 * Pen Up Command Plugin for Turtle Graphics
 * 
 * Lifts the pen so the turtle stops drawing.
 * Syntax: penup; or pu;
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

const token = new Token('penup', ['pu']);

export interface PenUpStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-penup';
}

export class PenUpCommandPlugin implements StatementPlugin<Located & PenUpStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
{
    readonly pluginTypes = ['parser', 'emit', 'walker'] as const;

    initializeParser(parser: Parser<LLVMIRType>): void
    {
        token.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return token.can_parse(source) && context.currentMode === 'statements';
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>): PipelineRunResult<Located & PenUpStatement>
    {
        const start = source.getPosition();
        token.parse(source);
        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-penup',
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is PenUpStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as PenUpStatement).customKind === 'turtle-penup';
    }

    can_emit(statement: ExpressionLite | Statement): statement is PenUpStatement
    {
        return this.can_walk(statement);
    }

    walk(_: PenUpStatement, context: PipelineContext<any>)
    {
        return context;
    }

    emit(_statement: PenUpStatement, context: LLVMCodeGenContext): PipelineRunResult<LLVMOutput>
    {

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: {
                kind: 'var', name: 'turtle_penup', type: {
                    kind: 'function', returnType: voidType, parameters: [
                    ]
                }
            },
            args: []
        });

        // context.currentBlock!.emit('call void @turtle_penup()');
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
