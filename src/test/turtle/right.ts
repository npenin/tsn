/**
 * Right Turn Command Plugin for Turtle Graphics
 * 
 * Turns the turtle right by a specified angle (degrees).
 * Syntax: right <angle> or rt <angle>
 */



import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { asExpression, asFailure, Parser, StringCursor } from '../../parser/parser.js';
import { f32Type, isValue, voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { Statement } from '../../parser/statements/index.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { LLVMOutput } from '../../compiler/llvm/index.js';
import type { NoPhaseSupport, ParseContext, PhaseSupport, PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/runner.js';

const token = new Token('right', ['rt']);

export interface RightStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-right';
    readonly angle: ExpressionLite;
}

export class RightCommandPlugin implements StatementPlugin<Located & RightStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>//, NoPhaseSupport<'walk'>
{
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
            customKind: 'turtle-right',
            angle: angle.output,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: LocatedASTNode): statement is Located & RightStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as Located & RightStatement).customKind === 'turtle-right';
    }

    can_emit(statement: LocatedASTNode): statement is Located & RightStatement
    {
        return this.can_walk(statement);
    }

    walk(statement: Located & RightStatement, context: PipelineContext<any>, walker: any): PipelineRunResult<Located & RightStatement>
    {
        const angleResult = walker.emit(statement.angle, context, walker);
        if (!angleResult?.success || !angleResult.output)
            return augmentResults(context.reportRecoverableError('Failed to emit right angle expression'), angleResult);

        return context.pass(statement);
    }

    emit(statement: RightStatement, context: LLVMCodeGenContext, walker: any): PipelineRunResult<LLVMOutput>
    {
        const angleResult = walker.emit(statement.angle, context, walker);
        if (!angleResult?.success || !angleResult.output)
            return augmentResults(context.reportRecoverableError('Failed to emit right angle expression'), angleResult);

        const angleVal = angleResult.output;

        if (!isValue(angleVal))
            return context.reportRecoverableError('Expected right angle to be a value');

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: {
                kind: 'var', name: 'turtle_right', type: {
                    kind: 'function', returnType: voidType, parameters: [
                        { name: 'angle', type: f32Type }
                    ]
                }
            },
            args: [angleVal]
        });
        //
        // context.currentBlock!.emit(`call void @turtle_right(float ${angleVal})`);
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
