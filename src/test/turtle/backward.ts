/**
 * Backward Command Plugin for Turtle Graphics
 * 
 * Moves the turtle backward by a specified distance.
 * Syntax: backward <distance> or bk <distance>
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { asExpression, asFailure, ParseContext, Parser, StringCursor } from '../../parser/parser.js';
import { isValue, llvmVoidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';
import { Token } from '../../parser/helpers/token.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import type { Statement } from '../../parser/statements/index.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { Located } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/runner.js';
import type { LLVMOutput } from '../../compiler/llvm/index.js';

const token = new Token('backward', ['bk']);

export interface BackwardStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-backward';
    readonly distance: ExpressionLite;
}

export class BackwardCommandPlugin implements StatementPlugin<Located & BackwardStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext>
{
    public readonly phases = ['parser', 'emit', 'walker'] as const;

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

        source.skipWhitespaceAndComments(context.tokens);

        const distance = asExpression(parser.parseExpression(source, context), context);
        if (!distance.success || !distance.output)
            return asFailure(distance);

        source.skipWhitespaceAndComments(context.tokens);
        if (!parser.tryReadEndOfStatement(source, context))
            return context;

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-backward',
            distance: distance.output,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is BackwardStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as BackwardStatement).customKind === 'turtle-backward';
    }
    can_emit(statement: ExpressionLite | Statement): statement is BackwardStatement
    {
        return this.can_walk(statement);
    }

    walk(statement: Located & BackwardStatement, context: PipelineContext<any>)
    {
        return context
    }

    emit(statement: BackwardStatement, context: LLVMCodeGenContext, walker: any): PipelineRunResult<LLVMOutput>
    {
        const distResult = walker.emit(statement.distance, context, walker);
        if (!distResult?.success || !distResult.output)
            return augmentResults(context.reportRecoverableError('Failed to emit backward distance expression'), distResult);
        const distVal = distResult.output;

        if (!isValue(distVal))
            return context.reportRecoverableError('Expected backward distance to be a value');

        context.currentBlock?.instructions.push({
            kind: 'call',
            type: llvmVoidType,
            func: {
                kind: 'var', name: 'turtle_backward', type: {
                    kind: 'function', returnType: llvmVoidType, parameters: [
                        { name: 'dist', type: distVal.type }
                    ]
                }
            },
            args: [distVal]
        });
        // context.currentBlock!.emit(`call void @turtle_backward(double ${distVal})`);

        return context.pass(undefined as unknown as LLVMOutput);
    }
}
