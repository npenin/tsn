/**
 * Repeat Command Plugin for Turtle Graphics
 * 
 * Repeats a block of commands a specified number of times.
 * Syntax: repeat <count> { <statements> }
 */


import type { ExpressionLite } from '../../parser/expressions/expression.js';
import { asExpression, asFailure, asStatement, Parser, StringCursor } from '../../parser/parser.js';
import type { StatementPlugin } from '../../shared/statement-plugin.js';
import { i32Type, isValue, voidType, type LLVMIRType } from '../../llvm-adapter/llvm-ir-ast.js';

import type { Statement } from '../../parser/statements/index.js';
import type { LLVMCodeGenContext } from '../../compiler/llvm/codeGenContext.js';
import type { LLVMEmitPlugin, LLVMOutput } from '../../compiler/llvm/index.js';
import type { ASTNoPhaseSupport, NoPhaseSupport, ParseContext, PipelineContext, PipelineRunResult } from '../../pipeline/types.js';
import type { ASTNode, Located, LocatedASTNode } from '../../shared/extensions.js';
import { augmentResults } from '../../pipeline/runner.js';

export interface RepeatStatement extends Statement
{
    readonly statementKind: 'custom';
    readonly customKind: 'turtle-repeat';
    readonly count: ExpressionLite;
    readonly body: Statement[];
}

export class RepeatCommandPlugin implements StatementPlugin<Located & RepeatStatement, LLVMIRType, LLVMOutput, LLVMCodeGenContext, LLVMEmitPlugin>
{
    public readonly pluginTypes = ['parser', 'emit', 'walker'] as const;

    can_parse(source: StringCursor, context: ParseContext): boolean
    {
        if (context.currentMode !== 'statements')
            return false;

        const src = source.freeze();
        src.skipWhitespaceAndComments();
        return src.read('repeat');
    }

    parse(source: StringCursor, context: ParseContext, parser: Parser<LLVMIRType>)
    {
        const start = source.getPosition();
        source.skipWhitespaceAndComments();

        if (!source.read('repeat'))
            return context.reportRecoverableError('Expected repeat', source.getPosition());

        source.skipWhitespaceAndComments();

        // Parse count expression
        const count = asExpression(parser.parseExpression(source, context), context);
        if (!count.success || !count.output)
            return count;

        source.skipWhitespaceAndComments();

        // Expect opening brace
        if (!source.read('{'))
            return context.reportRecoverableError('Expected { after repeat count', source.getPosition());

        // Parse body statements
        const body: Statement[] = [];
        source.skipWhitespaceAndComments();

        while (!source.eof)
        {
            // Check for closing brace
            const pos = source.offset;
            if (source.read('}'))
            {
                source.offset = pos; // Don't consume yet
                break;
            }

            const stmt = asStatement(parser.parseStatement(source, context, 1), context);

            if (!stmt.success || !stmt.output)
                return stmt;

            body.push(stmt.output);
            source.skipWhitespaceAndComments();
        }

        if (!source.read('}'))
            return context.reportRecoverableError('Expected } to close repeat block', source.getPosition());

        return context.pass({
            statementKind: 'custom',
            customKind: 'turtle-repeat',
            count: count.output,
            body,
            loc: { start, end: source.getPosition() }
        });
    }

    can_walk(statement: ExpressionLite | Statement): statement is RepeatStatement
    {
        return 'statementKind' in statement
            && statement.statementKind === 'custom'
            && (statement as RepeatStatement).customKind === 'turtle-repeat';
    }

    can_emit(statement: ExpressionLite | Statement): statement is RepeatStatement
    {
        return this.can_walk(statement);
    }

    walk(statement: Located & RepeatStatement, context: PipelineContext<any>, walker: ASTNoPhaseSupport)
    {
        const result = augmentResults<LocatedASTNode>(context, walker.walk(statement.count as LocatedASTNode, context, walker));
        for (const stmt of statement.body)
        {
            augmentResults(result, walker.walk(stmt as LocatedASTNode, context, walker));
        }
        return result;
    }

    emit(statement: Located & RepeatStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin)
    {
        const block = context.currentBlock!;
        // Emit count expression
        const countResult = walker.emit(statement.count as LocatedASTNode, context, walker);
        if (!countResult?.success || !countResult.output)
            return augmentResults(context.reportRecoverableError('Failed to emit repeat count expression'), countResult);

        const countVal = countResult.output;

        // Create loop counter
        const counterPtr = context.nextSSA();
        block.instructions.push({
            kind: 'alloca',
            type: { kind: 'ptr', to: i32Type },
            result: counterPtr,
        });
        block.instructions.push({
            kind: 'store',
            value: { kind: 'const-int', value: 0, type: i32Type },
            ptr: { kind: 'ssa', name: counterPtr, type: { kind: 'ptr', to: i32Type } }
        });
        // block.emit(`${counterPtr} = alloca i32`);
        // block.emit(`store i32 0, i32* ${counterPtr}`);

        // Create loop labels
        const loopId = context.nextSSA().replace('%', '');
        const condLabel = `loop.cond.${loopId}`;
        const bodyLabel = `loop.body.${loopId}`;
        const endLabel = `loop.end.${loopId}`;

        // Jump to condition
        block.instructions.push({
            kind: 'br',
            label: condLabel,
        });
        // block.emit(`br label %${condLabel}`);

        // Condition block
        block.instructions.push({
            kind: 'label',
            text: condLabel,
        });
        // block.emit(`${condLabel}:`);
        const counterVal = context.nextSSA();
        block.instructions.push({
            kind: 'load',
            result: counterVal,
            type: i32Type,
            ptr: { kind: 'ssa', name: counterPtr, type: { kind: 'ptr', to: i32Type } }
        });

        // block.emit(`${counterVal} = load i32, i32* ${counterPtr}`);

        const cmp = context.nextSSA();

        if (!isValue(countVal))
            return context.reportRecoverableError('Expected repeat count to be a value');

        block.instructions.push({
            kind: 'icmp',
            result: cmp,
            cond: 'slt',
            type: i32Type,
            left: { kind: 'ssa', name: counterVal, type: i32Type },
            right: countVal,
        }, {
            kind: 'condbr',
            condition: { kind: 'ssa', name: cmp, type: i32Type },
            thenLabel: bodyLabel,
            elseLabel: endLabel,
        }, {
            kind: 'label',
            text: bodyLabel,
        });
        // block.emit(`${cmp} = icmp slt i32 ${counterVal}, ${countVal}`);
        // block.emit(`br i1 ${cmp}, label %${bodyLabel}, label %${endLabel}`);

        // Body block
        // block.emit(`${bodyLabel}:`);

        for (const stmt of statement.body)
        {
            const result = walker.emit(stmt as LocatedASTNode, context, walker);
            if (!result.success)
                return result;
        }

        // Increment counter
        const newCounter = context.nextSSA();
        block.instructions.push({
            kind: 'binop',
            op: 'add',
            left: { kind: 'ssa', name: counterVal, type: i32Type },
            right: { kind: 'const-int', value: 1, type: i32Type },
            result: newCounter,
            type: i32Type,
        }, {
            kind: 'store',
            value: { kind: 'ssa', name: newCounter, type: i32Type },
            ptr: { kind: 'ssa', name: counterPtr, type: { kind: 'ptr', to: i32Type } }
        }, {
            kind: 'br',
            label: condLabel,
        }, {
            kind: 'label',
            text: endLabel,
        });
        //
        // block.emit(`${newCounter} = add i32 ${counterVal}, 1`);
        // block.emit(`store i32 ${newCounter}, i32* ${counterPtr}`);
        // block.emit(`br label %${condLabel}`);

        // End block
        // block.emit(`${endLabel}:`);
        return context.pass(undefined as unknown as LLVMOutput);
    }
}
