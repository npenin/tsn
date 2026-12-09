import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { Parser } from '../../../../parser/parser.js';

import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { ReturnStatement, Statement } from '../../../../parser/statements/index.js';
import { boxingEnabled, isValuePointer } from '../value-emit.js';
import { coerceNumeric } from '../../numeric-coerce.js';
import { leaveTries } from './try-emit.js';
import { isValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import { emitDrops } from '../ownership/drops.js';
import { zeroValue } from '../erasure.js';
import { irKind } from '../../../../llvm-adapter/llvm-ir-ast.js';

export class ReturnStatementEmitPlugin
    extends LLVMEmitPlugin<Located & ReturnStatement>
{
    can_emit(expression: LocatedASTNode): expression is Located & ReturnStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'return';
    }

    emit(statement: Located & ReturnStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const block = context.currentBlock!;

        if (statement.value)
        {
            const value = walker.emit(statement.value as Located & ExpressionLite, context, walker);
            if (!value?.success || !value.output)
            {
                return augmentResults(context.reportRecoverableError('Failed to emit return value expression', statement.loc), value);
            }
            // `return log();` in a `void` function: the call has been made, what is left is a plain return
            if (!isValue(value.output) && context.currentReturnType?.kind === 'void')
                return this.emit({ ...statement, value: undefined }, context, walker);
            if (!isValue(value.output))
                return context.reportRecoverableError('Expected return value to be an SSA value', statement.loc);

            // The function being emitted is the last one pushed; convert the value (e.g. an `i32` literal
            // returned from a `u8` / `double` function) to its declared return type.
            const returnType = context.currentReturnType;
            const crossesAnyBoundary = !!returnType && boxingEnabled(context) && isValuePointer(returnType) !== isValuePointer(value.output.type);
            const returned = returnType && returnType.kind !== 'void' && (crossesAnyBoundary || irKind(returnType) !== irKind(value.output.type))
                ? coerceNumeric(value.output, returnType, context) ?? value.output
                : value.output;
            // leaving a `try` by returning removes its exception handlers
            const left = leaveTries(context, walker, 0);
            if (left)
                return left;
            // after the value is computed and `finally` has run: both may read an owned local
            emitDrops(context, walker, 0, statement.loc);
            // `return f();` / `return void 0;` in a function returning `void`: the value is dropped
            if (returnType?.kind === 'void')
                block.instructions.push({ kind: 'ret' });
            else
                block.instructions.push({
                    kind: 'ret',
                    value: returned
                });
        }
        else
        {
            const left = leaveTries(context, walker, 0);
            if (left)
                return left;
            // after the value is computed and `finally` has run: both may read an owned local
            emitDrops(context, walker, 0, statement.loc);
            // a bare `return;` in a function that has a result (`string | undefined`) gives what falling off its end gives
            const returnType = context.currentReturnType;
            block.instructions.push(returnType && returnType.kind !== 'void' ? { kind: 'ret', value: zeroValue(returnType) } : { kind: 'ret' });
        }
        return context;
    }
}
