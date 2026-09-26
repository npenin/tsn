/**
 * Left Turn Command Plugin for Turtle Graphics
 * 
 * Turns the turtle left by a specified angle (degrees).
 * Syntax: left <angle> or lt <angle>
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { asExpression, asFailure, Parser, StringCursor } from '../../parser/parser.js';
import { f32Type, isValue, voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { Statement } from '../../parser/statements/index.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { LLVMEmitPlugin, LLVMOutput } from '../../compiler/llvm/index.js';
import type { ParseContext, PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/runner.js';

const token = new Token('left', ['lt']);

export interface LeftStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-left';
    readonly angle: ExpressionLite;
}

export class LeftCommandPlugin implements StatementPlugin<Located & LeftStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext, LLVMEmitPlugin>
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

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>)
    {
        const start = source.getPosition();
        token.parse(source);

        source.skipWhitespaceAndComments();

        const angle = asExpression(parser.parseExpression(source, context), context);
        if (!angle.success || !angle.output)
            return asFailure(angle);

        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-left',
            angle: angle.output,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is LeftStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as LeftStatement).customKind === 'turtle-left';
    }

    can_emit(statement: ExpressionLite | Statement): statement is LeftStatement
    {
        return this.can_walk(statement);
    }

    walk(_: LeftStatement, context: PipelineContext<any>)
    {
        return context;
    }

    emit(statement: Located & LeftStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): PipelineRunResult<LLVMOutput>
    {
        const angleResult = walker.emit(statement.angle as LocatedASTNode, context, walker);
        if (!angleResult?.success || !angleResult.output)
            return augmentResults(context.reportRecoverableError('Failed to emit left angle expression'), angleResult);

        const angleVal = angleResult.output;
        if (!isValue(angleVal))
            return augmentResults(context.reportRecoverableError('Invalid angle value'), angleResult);

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: { kind: 'var', name: 'turtle_left', type: { kind: 'function', returnType: voidType, parameters: [{ name: 'angle', type: f32Type }] } },
            args: [angleVal]
        });
        // context.currentBlock!.emit(`call void @turtle_left(double ${angleVal})`);
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
