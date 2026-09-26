import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';

import type { ForStatement, TraditionalForStatement, ForInStatement, ForOfStatement } from '../../../../parser/statements/index.js';
import { i1Type, i32Type, i8Type, isValue, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';

export class ForStatementEmitPlugin extends LLVMEmitPlugin<Located & ForStatement>
{
    readonly pluginTypes = ['emit'] as const;
    private labelCounter = 0;

    can_emit(expression: LocatedASTNode): expression is Located & ForStatement
    {
        return 'statementKind' in expression && expression.statementKind === 'for';
    }

    emit(statement: Located & ForStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        if ('loopType' in statement)
        {
            const loopType = statement.loopType;
            switch (loopType)
            {
                case 'traditional':
                    return this.handleTraditionalFor(statement, context, walker);
                case 'for-in':
                    return this.handleForIn(statement, context, walker);
                case 'for-of':
                    return this.handleForOf(statement, context, walker);
                default:
                    return context.reportRecoverableError(`Unknown for loop type: ${loopType}`);
            }
        }
        else
        {
            // Fallback for old-style ForStatement (backward compatibility)
            return this.handleTraditionalFor(statement, context, walker);
        }
    }

    private handleTraditionalFor(statement: Located & TraditionalForStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        const block = context.currentBlock!;

        const condLabel = `for.cond.${this.labelCounter}`;
        const bodyLabel = `for.body.${this.labelCounter}`;
        const incLabel = `for.inc.${this.labelCounter}`;
        const endLabel = `for.end.${this.labelCounter}`;
        this.labelCounter++;

        if (statement.initializer)
        {
            const result = walker.emit(statement.initializer, context, walker);
            if (!result.success)
                return result;
        }

        block.instructions.push({ kind: 'br', label: condLabel });
        block.instructions.push({ kind: 'label', text: condLabel });
        if (statement.condition)
        {
            const condValue = walker.emit(statement.condition, context, walker);
            if (!condValue?.success || !condValue.output || !isValue(condValue.output))
            {
                return augmentResults(context.reportRecoverableError('Failed to emit for condition expression'), condValue);
            }
            block.instructions.push({ kind: 'condbr', condition: condValue.output, thenLabel: bodyLabel, elseLabel: endLabel });
        }
        else
        {
            block.instructions.push({ kind: 'br', label: bodyLabel });
        }

        block.instructions.push({ kind: 'label', text: bodyLabel });
        const bodyResult = walker.emit(statement.body, context, walker);
        if (!bodyResult.success)
            return bodyResult;
        block.instructions.push({ kind: 'br', label: incLabel });

        block.instructions.push({ kind: 'label', text: incLabel });
        if (statement.increment)
        {
            const incResult = walker.emit(statement.increment, context, walker);
            if (!incResult?.success)
                return augmentResults(context.reportRecoverableError('Failed to emit for increment expression'), incResult);
        }
        block.instructions.push({ kind: 'br', label: condLabel });

        block.instructions.push({ kind: 'label', text: endLabel });

        return context;
    }

    private handleForIn(statement: Located & ForInStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        context.enterScope(statement);
        try
        {
            const block = context.currentBlock!;

            // For for-in loops, we iterate over object keys
            // For now, we'll implement basic support assuming an array-like structure
            // This is a placeholder implementation that would need array/object type support

            const forLabel = `for.in.${this.labelCounter}`;
            const bodyLabel = `for.in.body.${this.labelCounter}`;
            const endLabel = `for.in.end.${this.labelCounter}`;
            this.labelCounter++;

            // Emit the object expression
            const objectResult = walker.emit(statement.object, context, walker);
            if (!objectResult?.success || !objectResult.output)
            {
                return augmentResults(context.reportRecoverableError('Failed to emit for-in object expression'), objectResult);
            }
            if (!isValue(objectResult.output))
                return augmentResults(context.reportRecoverableError('for-in object did not produce a value'), objectResult);
            const objectValue = objectResult.output;

            // Initialize counter to 0
            const counterReg = context.nextSSA();
            const counterPtrType: LLVMIRType = { kind: 'ptr', to: i32Type };
            block.instructions.push({ kind: 'alloca', result: counterReg, type: i32Type });
            block.instructions.push({ kind: 'store', value: { kind: 'const-int', value: 0, type: i32Type }, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });

            // Get object length (placeholder - would depend on object type)
            const lengthReg = context.nextSSA();
            block.instructions.push({ kind: 'comment', text: 'Length extraction for object (requires type information)' });
            block.instructions.push({
                kind: 'call',
                result: lengthReg,
                func: { kind: 'var', name: 'get_object_length', type: { kind: 'function', returnType: i32Type, parameters: [{ name: 'obj', type: { kind: 'ptr', to: i8Type } }] } },
                args: [objectValue],
                type: i32Type
            });

            // Branch to loop condition
            block.instructions.push({ kind: 'br', label: forLabel });

            // Loop condition
            block.instructions.push({ kind: 'label', text: forLabel });
            const counterVal = context.nextSSA();
            block.instructions.push({ kind: 'load', result: counterVal, type: i32Type, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });
            const cond = context.nextSSA();
            block.instructions.push({
                kind: 'icmp',
                cond: 'slt',
                type: i32Type,
                result: cond,
                left: { kind: 'ssa', name: counterVal, type: i32Type },
                right: { kind: 'ssa', name: lengthReg, type: i32Type }
            });
            block.instructions.push({ kind: 'condbr', condition: { kind: 'ssa', name: cond, type: i1Type }, thenLabel: bodyLabel, elseLabel: endLabel });

            // Loop body
            block.instructions.push({ kind: 'label', text: bodyLabel });

            // Get key at current index and bind to variable
            const keyReg = context.nextSSA();
            block.instructions.push({
                kind: 'call',
                result: keyReg,
                func: { kind: 'var', name: 'get_object_key_at_index', type: { kind: 'function', returnType: { kind: 'ptr', to: i8Type }, parameters: [{ name: 'obj', type: { kind: 'ptr', to: i8Type } }, { name: 'index', type: i32Type }] } },
                args: [objectValue, { kind: 'ssa', name: counterVal, type: i32Type }],
                type: { kind: 'ptr', to: i8Type }
            });

            // Store the key in the loop variable
            context.setVariableSSA(statement.variable as string, keyReg);

            // Emit body statement
            const bodyResult = walker.emit(statement.body, context, walker);
            if (!bodyResult.success)
                return bodyResult;

            // Increment counter
            const newCounterVal = context.nextSSA();
            block.instructions.push({
                kind: 'binop',
                op: 'add',
                result: newCounterVal,
                type: i32Type,
                left: { kind: 'ssa', name: counterVal, type: i32Type },
                right: { kind: 'const-int', value: 1, type: i32Type }
            });
            block.instructions.push({ kind: 'store', value: { kind: 'ssa', name: newCounterVal, type: i32Type }, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });
            block.instructions.push({ kind: 'br', label: forLabel });

            // End label
            block.instructions.push({ kind: 'label', text: endLabel });
            return context;
        }
        catch (e)
        {
            console.error('Error emitting for-in statement:', e);
            throw e;
        }
        finally
        {
            context.exitScope(statement);
        }
    }

    private handleForOf(statement: Located & ForOfStatement, context: LLVMCodeGenContext, walker: LLVMEmitPlugin): CompilerResult
    {
        context.enterScope(statement);
        try
        {
            const block = context.currentBlock!;

            // For for-of loops, we iterate over array elements
            // This implementation assumes array support

            const forLabel = `for.of.${this.labelCounter}`;
            const bodyLabel = `for.of.body.${this.labelCounter}`;
            const endLabel = `for.of.end.${this.labelCounter}`;
            this.labelCounter++;

            // Emit the iterable expression
            const iterableResult = walker.emit(statement.iterable, context, walker);
            if (!iterableResult?.success || !iterableResult.output)
            {
                return augmentResults(context.reportRecoverableError('Failed to emit for-of iterable expression'), iterableResult);
            }
            if (!isValue(iterableResult.output))
                return augmentResults(context.reportRecoverableError('for-of iterable did not produce a value'), iterableResult);
            const iterableValue = iterableResult.output;

            // Initialize counter to 0
            const counterReg = context.nextSSA();
            const counterPtrType: LLVMIRType = { kind: 'ptr', to: i32Type };
            block.instructions.push({ kind: 'alloca', result: counterReg, type: i32Type });
            block.instructions.push({ kind: 'store', value: { kind: 'const-int', value: 0, type: i32Type }, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });

            // Get array length
            const lengthReg = context.nextSSA();
            block.instructions.push({ kind: 'comment', text: 'Length extraction for iterable (requires type information)' });
            block.instructions.push({
                kind: 'call',
                result: lengthReg,
                func: { kind: 'var', name: 'get_array_length', type: { kind: 'function', returnType: i32Type, parameters: [{ name: 'arr', type: { kind: 'ptr', to: i8Type } }] } },
                args: [iterableValue],
                type: i32Type
            });

            // Branch to loop condition
            block.instructions.push({ kind: 'br', label: forLabel });

            // Loop condition
            block.instructions.push({ kind: 'label', text: forLabel });
            const counterVal = context.nextSSA();
            block.instructions.push({ kind: 'load', result: counterVal, type: i32Type, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });
            const cond = context.nextSSA();
            block.instructions.push({
                kind: 'icmp',
                cond: 'slt',
                type: i32Type,
                result: cond,
                left: { kind: 'ssa', name: counterVal, type: i32Type },
                right: { kind: 'ssa', name: lengthReg, type: i32Type }
            });
            block.instructions.push({ kind: 'condbr', condition: { kind: 'ssa', name: cond, type: i1Type }, thenLabel: bodyLabel, elseLabel: endLabel });

            // Loop body
            block.instructions.push({ kind: 'label', text: bodyLabel });

            // Get element at current index
            const elemReg = context.nextSSA();
            block.instructions.push({
                kind: 'call',
                result: elemReg,
                func: { kind: 'var', name: 'get_array_element', type: { kind: 'function', returnType: { kind: 'ptr', to: i8Type }, parameters: [{ name: 'arr', type: { kind: 'ptr', to: i8Type } }, { name: 'index', type: i32Type }] } },
                args: [iterableValue, { kind: 'ssa', name: counterVal, type: i32Type }],
                type: { kind: 'ptr', to: i8Type }
            });

            // Store the element in the loop variable
            context.setVariableSSA(statement.variable as string, elemReg);

            // Emit body statement
            const bodyResult = walker.emit(statement.body, context, walker);
            if (!bodyResult.success)
                return bodyResult;

            // Increment counter
            const newCounterVal = context.nextSSA();
            block.instructions.push({
                kind: 'binop',
                op: 'add',
                result: newCounterVal,
                type: i32Type,
                left: { kind: 'ssa', name: counterVal, type: i32Type },
                right: { kind: 'const-int', value: 1, type: i32Type }
            });
            block.instructions.push({ kind: 'store', value: { kind: 'ssa', name: newCounterVal, type: i32Type }, ptr: { kind: 'ssa', name: counterReg, type: counterPtrType } });
            block.instructions.push({ kind: 'br', label: forLabel });

            // End label
            block.instructions.push({ kind: 'label', text: endLabel });
            return context;
        }
        catch (e)
        {
            debugger;
            throw e;
        }
        finally
        {
            context.exitScope(statement);
        }
    }
}
