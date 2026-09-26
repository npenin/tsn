/**
 * Forward Command Plugin for Turtle Graphics
 * 
 * Moves the turtle forward by a specified distance.
 * Syntax: forward <distance> or fd <distance>
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { asExpression, asFailure, Parser, StringCursor } from '../../parser/parser.js';
import { isValue, voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { Statement } from '../../parser/statements/index.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { LLVMOutput } from '../../compiler/llvm/index.js';
import type { ParseContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/runner.js';

const token = new Token('forward', ['fd']);

export interface ForwardStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-forward';
    readonly distance: ExpressionLite;
}

export class ForwardCommandPlugin implements StatementPlugin<Located & ForwardStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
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

        const distance = asExpression(parser.parseExpression(source, context), context);
        if (!distance.success || !distance.output)
            return asFailure(distance);

        source.skipWhitespaceAndComments();
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-forward',
            distance: distance.output,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: LocatedASTNode): statement is Located & ForwardStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as Located & ForwardStatement).customKind === 'turtle-forward';
    }

    can_emit(statement: LocatedASTNode): statement is Located & ForwardStatement
    {
        return this.can_walk(statement)
    }

    walk(_: Located & ForwardStatement, context: PipelineRunResult<any>)
    {
        return context;
    }

    emit(statement: Located & ForwardStatement, context: LLVMCodeGenContext, walker: any): PipelineRunResult<LLVMOutput>
    {
        const distResult = walker.emit(statement.distance, context, walker);
        if (!distResult?.success)
        {
            return augmentResults(context.reportRecoverableError('Failed to emit forward distance expression'), distResult);
        }
        const distVal = distResult.output;

        if (!isValue(distVal))
            return context.reportRecoverableError('Expected forward distance to be a value');

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: voidType,
            func: {
                kind: 'var', name: 'turtle_forward', type: {
                    kind: 'function', returnType: voidType, parameters: [
                        { name: 'dist', type: distVal.type }
                    ]
                }
            },
            args: [distVal]
        });
        // context.currentBlock!.emit(`call void @turtle_forward(double ${distVal})`);
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
