import { LLVMEmitPlugin, type CompilerResult } from '../../emit-plugin.js';
import type { Expression, ExpressionLite } from '../../../../parser/expressions/expression.js';

import { ConstantExpression } from '../../../../parser/expressions/constant-expression.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { Statement } from '../../../../parser/statements/index.js';
import { i8Type, i32Type, type LLVMIRType, i64Type } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { JsValues } from '../../../plugins/ecmascript/llvm.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';

export class StringLiteralEmitPlugin extends LLVMEmitPlugin<Located & ConstantExpression<string>>
{
    can_emit(expression: LocatedASTNode): expression is Located & ConstantExpression<string>
    {
        return 'type' in expression && expression.type === 'const' && typeof (expression as Located & ConstantExpression<any>).value === 'string';
    }

    emit(expression: Located & ConstantExpression<string>, context: LLVMCodeGenContext): CompilerResult
    {
        const globalName = context.nextLabel('str_data');
        const strValue = expression.value;
        if ((expression as ConstantExpression<string> & { llvmCString?: boolean }).llvmCString)
        {
            const bytes = new TextEncoder().encode(`${strValue}\0`);
            const arrayType = { kind: 'array' as const, elementType: i8Type, count: bytes.length };
            const cStringValue = `${strValue}\0`;
            context.module.globals.push({
                kind: 'global',
                name: globalName,
                type: arrayType,
                value: { kind: 'const-string', value: cStringValue, type: arrayType },
                isConst: true
            });

            const dataPtr = context.nextSSA();
            context.currentBlock!.instructions.push({
                kind: 'gep',
                result: dataPtr,
                type: arrayType,
                ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: arrayType } },
                indices: [
                    { kind: 'const-int', value: 0, type: i32Type },
                    { kind: 'const-int', value: 0, type: i32Type }
                ]
            });
            return context.pass({ kind: 'ssa', name: dataPtr, type: { kind: 'cstring' } });
        }

        const strLen = strValue.length;

        context.module.globals.push({
            kind: 'global',
            name: globalName,
            type: { kind: 'array', elementType: i8Type, count: strLen },
            value: { kind: 'const-string', value: strValue, type: { kind: 'array', elementType: i8Type, count: strLen } },
            isConst: true
        });

        context.module.functions.push({
            kind: 'function',
            name: '__ecmascript_string_literal',
            returnType: JsValues.string.type,
            parameters: [
                { name: 'data', type: { kind: 'ptr', to: i8Type } },
                { name: 'len', type: i32Type },
            ],
            blocks: [],
            linkage: 'external',
        });

        const dataPtr = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'gep',
            result: dataPtr,
            type: { kind: 'array', elementType: i8Type, count: strLen },
            ptr: { kind: 'var', name: `@${globalName}`, type: { kind: 'ptr', to: { kind: 'array', elementType: i8Type, count: strLen } } },
            indices: [
                { kind: 'const-int', value: 0, type: i32Type },
                { kind: 'const-int', value: 0, type: i32Type }
            ]
        });

        const result = context.nextSSA();
        const returnType: LLVMIRType = JsValues.string.type;
        context.currentBlock!.instructions.push({
            kind: 'call',
            result,
            optional: true,
            func: {
                kind: 'var',
                name: '@__ecmascript_string_literal',
                type: { kind: 'function', returnType, parameters: [{ name: 'data', type: { kind: 'ptr', to: i8Type } }, { name: 'len', type: i32Type }] }
            },
            args: [
                { kind: 'ssa', name: dataPtr, type: { kind: 'ptr', to: i8Type } },
                { kind: 'const-int', value: strLen, type: i32Type }
            ],
            type: returnType
        });

        return context.pass({ kind: 'ssa', name: result, type: returnType, literal: { kind: 'const-string', ssa: { kind: 'ssa', name: dataPtr, type: { kind: 'cstring' } }, value: expression.value, type: { kind: 'cstring' } } });
    }
}
