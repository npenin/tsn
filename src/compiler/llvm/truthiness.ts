import type { ClassType } from '../semantic/plugins/type-inference/_types.js';
import type { LLVMIRValue } from '../../llvm-adapter/llvm-ir-ast.js';
import { i1Type } from '../../llvm-adapter/llvm-ir-ast.js';
import { boxingEnabled, callValueFunction, isValuePointer } from './plugins/value-emit.js';
import type { LLVMCodeGenContext } from './codeGenContext.js';
import { lookupRegisteredClass } from '../semantic/plugins/type-inference/_inheritance.js';
import { ensureFunctionDeclared } from './plugins/statements/vtable.js';

/** Lowers any value to an `i1` using JS-like truthiness: non-zero numbers and non-null pointers are true. */
export function emitTruthiness(value: LLVMIRValue, context: LLVMCodeGenContext): LLVMIRValue | undefined
{
    const type = value.type;
    if (type.kind === 'i1')
        return value;
    // an `any` / `unknown` box: truthiness depends on its tag (`0`, `""`, `undefined` are falsy)
    if (boxingEnabled(context) && isValuePointer(type))
        return callValueFunction(context, 'truthy', [value], i1Type);

    // a class that decides its own truthiness (`static __truthy(value)`, e.g. an empty string is falsy)
    let className: string | undefined = undefined;
    if (type.kind === 'ptr' && type.to.kind === 'struct')
    {
        const structName: string | undefined = (type.to as { name?: string }).name;
        className = structName?.replace(/^%?class\./, '');
    }
    let cls: ClassType<any> | undefined = undefined;
    if (className)
        cls = lookupRegisteredClass(className);
    if (cls?.staticType.kind === 'object' && cls.staticType.properties.has('__truthy'))
    {
        const hook = ensureFunctionDeclared(context, `${className}.__truthy`);
        // the hook only compares its argument to `undefined`, so lowering it does not come back here
        if (hook)
        {
            const call = context.nextSSA();
            context.currentBlock!.instructions.push({
                kind: 'call', result: call,
                func: { kind: 'var', name: hook.name, type: { kind: 'function', returnType: hook.returnType, parameters: hook.parameters } },
                args: [value], type: hook.returnType,
            });
            return { kind: 'ssa', name: call, type: i1Type };
        }
    }

    const block = context.currentBlock!;
    const result = context.nextSSA();
    switch (type.kind)
    {
        case 'float':
        case 'double':
            // NaN is falsy in JS, `une` is true for NaN, so compare `one` (ordered, not equal).
            block.instructions.push({ kind: 'fcmp', result, type, cond: 'one', left: value, right: { kind: 'const-float', value: 0, type } });
            break;
        case 'i8': case 'u8': case 'i16': case 'u16': case 'i32': case 'u32':
        case 'i64': case 'u64': case 'i128': case 'u128':
            block.instructions.push({ kind: 'icmp', result, type, cond: 'ne', left: value, right: { kind: 'const-int', value: 0, type } });
            break;
        case 'ptr':
        case 'jsvalue':
        case 'cstring':
            block.instructions.push({ kind: 'icmp', result, type, cond: 'ne', left: value, right: { kind: 'const-null', type } });
            break;
        default:
            return undefined;
    }
    return { kind: 'ssa', name: result, type: i1Type };
}
