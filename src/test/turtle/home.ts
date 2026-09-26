/**
 * Home Command Plugin for Turtle Graphics
 * 
 * Returns the turtle to the center (0,0) facing up.
 * Syntax: home;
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

const token = new Token('home');

export interface HomeStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-home';
}

export class HomeCommandPlugin implements StatementPlugin<Located & HomeStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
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

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>): PipelineRunResult<Located & HomeStatement>
    {
        const start = source.getPosition();
        token.parse(source);
        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-home',
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is HomeStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as HomeStatement).customKind === 'turtle-home';
    }

    can_emit(statement: ExpressionLite | Statement): statement is HomeStatement
    {
        return this.can_walk(statement);
    }

    walk(_: HomeStatement, context: PipelineContext<any>)
    {
        return context;
    }

    emit(_statement: HomeStatement, context: LLVMCodeGenContext): PipelineRunResult<LLVMOutput>
    {

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: { kind: 'var', name: 'turtle_home', type: { kind: 'function', returnType: voidType, parameters: [] } },
            args: []
        });
        // !.emit('call void @turtle_home()');
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
