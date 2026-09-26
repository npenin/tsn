/**
 * Pen Color Command Plugin for Turtle Graphics
 * 
 * Sets the pen color.
 * Syntax: pencolor <color>; or color <color>;
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { Parser, StringCursor } from '../../parser/parser.js';
import { i32Type, voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { Statement } from '../../parser/statements/index.js';
import type { LLVMOutput } from '../../compiler/llvm/index.js';
import type { ParseContext, PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';

export interface PenColorStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-pencolor';
    readonly color: string;
}

const colorToken = new Token('color', ['pencolor']);

export class PenColorCommandPlugin implements StatementPlugin<Located & PenColorStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
{
    public readonly pluginTypes = ['parser', 'emit', 'walker'] as const;

    initializeParser(parser: Parser<LLVMIRType>): void
    {
        colorToken.registerKeyword(parser);
    }

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        return colorToken.can_parse(source) && context.currentMode === 'statements';
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>): PipelineRunResult<Located & PenColorStatement>
    {
        const start = source.getPosition();
        source.skipWhitespaceAndComments();

        colorToken.parse(source);

        source.skipWhitespaceAndComments();

        const color = parser.readIdentifier(source);
        if (!color)
        {
            return context.reportRecoverableError('Expected color name after pencolor', source.getPosition());
        }

        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-pencolor',
            color,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is PenColorStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as PenColorStatement).customKind === 'turtle-pencolor';
    }


    can_emit(statement: ExpressionLite | Statement): statement is PenColorStatement
    {
        return this.can_walk(statement);
    }

    walk(_: Located & PenColorStatement, context: PipelineContext<any>)
    {
        return context;
    }
    emit(statement: Located & PenColorStatement, context: LLVMCodeGenContext): PipelineRunResult<LLVMOutput>
    {
        // Emit as a color index or string pointer - simplified to index for now
        const colorIndex = this.colorToIndex(statement.color);


        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: {
                kind: 'var', name: 'turtle_pencolor', type: {
                    kind: 'function', returnType: voidType, parameters: [
                        { name: 'color', type: i32Type }
                    ]
                }
            },
            args: [{ kind: 'const-int', value: colorIndex, type: i32Type }]
        });

        // context.currentBlock!.emit(`call void @turtle_pencolor(i32 ${colorIndex})`);
        return context.pass(undefined as unknown as LLVMOutput);
    }

    private colorToIndex(color: string): number
    {
        const colors: Record<string, number> = {
            black: 0,
            white: 1,
            red: 2,
            green: 3,
            blue: 4,
            yellow: 5,
            orange: 6,
            purple: 7,
            pink: 8,
            brown: 9
        };
        return colors[color.toLowerCase()] ?? 0;
    }
}
