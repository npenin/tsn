import { LLVMEmitPlugin, type CompilerResult, type ILLVMEmitPlugin, type LLVMTypeInferenceContext } from '../../emit-plugin.js';
import type { LLVMCodeGenContext } from '../../codeGenContext.js';
import type { NewExpression } from '../../../../parser/expressions/new-expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ASTNode, Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { isValue, type LLVMIRValue } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { Type } from '../../../semantic/plugins/type-inference/_types.js';
import { boxValue, isValuePointer } from '../value-emit.js';
import { cast, slotType } from '../slots.js';
import { getSemanticType, lowerSemanticType } from '../type-inference/inferred-type.js';
import { asPlainObject, asPointer, emitDynamicKey, ensureJSObjectRuntime, jsObjectPointer, writeProperty, writePropertyByKey } from '../statements/plain-class.js';
import { ensureFunctionDeclared } from '../statements/vtable.js';

/** `{ x: 1, y: 2 }`: a plain object (JSObject with no prototype) whose properties are set one by one */
/** the declared type of property `key` in the contextual type of a literal: an object type, or a union / intersection of them */
function declaredPropertyType(type: Type<any> | undefined, key: string, typeContext: LLVMTypeInferenceContext | undefined, depth = 0): Type<any> | undefined
{
    if (!type || depth > 6)
        return undefined;
    switch (type.kind)
    {
        case 'object':
            return type.properties.get(key)?.type;
        case 'typeRef':
        {
            let target: Type<any> | undefined = type.base;
            // an interface imported with `import type` only is not bound in this phase: the loaded modules export it
            if (!target && type.name && typeContext)
                for (const module of typeContext.modules.values())
                {
                    const exported = module.output?.exports[type.name];
                    if (exported?.kind === 'object')
                    {
                        target = exported;
                        break;
                    }
                }
            return declaredPropertyType(target, key, typeContext, depth + 1);
        }
        case 'generic':
            return declaredPropertyType(type.base, key, typeContext, depth + 1);
        case 'intersection':
        case 'union':
            for (const member of type.members)
            {
                const found = declaredPropertyType(member, key, typeContext, depth + 1);
                if (found)
                    return found;
            }
            return undefined;
        default:
            return undefined;
    }
}

export class ObjectLiteralEmitPlugin extends LLVMEmitPlugin<Located & NewExpression<any>>
{
    can_emit(node: LocatedASTNode): node is Located & NewExpression<any>
    {
        return 'type' in node && node.type === ExpressionType.NewExpression && 'newType' in node && node.newType === '{';
    }

    emit(expression: Located & NewExpression<any>, context: LLVMCodeGenContext, walker: ILLVMEmitPlugin): CompilerResult
    {
        ensureJSObjectRuntime(context);
        const create = ensureFunctionDeclared(context, 'JSObject.create');
        if (!create)
            return context.reportRecoverableError('The JSObject runtime is not available for this object literal', expression.loc);
        const result = context.nextSSA();
        context.currentBlock!.instructions.push({
            kind: 'call', result,
            func: { kind: 'var', name: 'JSObject.create', type: { kind: 'function', returnType: create.returnType, parameters: create.parameters } },
            args: [{ kind: 'const-null', type: jsObjectPointer }],
            type: create.returnType,
        });
        const object = { kind: 'ssa' as const, name: result, type: jsObjectPointer };

        const typeContext = context.executedPhases.llvmInferType as LLVMTypeInferenceContext | undefined;
        for (const entry of expression.init)
        {
            const spread = entry.source as unknown as { type?: string; source?: unknown };
            if (spread.type === 'spread')
            {
                const copied = walker.emit(spread.source as ASTNode as LocatedASTNode, context, walker);
                if (!copied.success || !isValue(copied.output))
                    return copied.success ? context.reportRecoverableError('Spread value did not produce an object', expression.loc) : copied;
                const assign = ensureFunctionDeclared(context, 'JSObject.assign');
                if (!assign)
                    return context.reportRecoverableError('JSObject.assign is not available', expression.loc);
                context.currentBlock!.instructions.push({
                    kind: 'call',
                    func: { kind: 'var', name: 'JSObject.assign', type: { kind: 'function', returnType: assign.returnType, parameters: assign.parameters } },
                    // a spread of an `any` / `unknown` value: the box holds the object
                    args: [object, asPointer(context, asPlainObject(context, copied.output) ?? copied.output, jsObjectPointer)],
                    type: assign.returnType,
                });
                continue;
            }
            const member = entry.member as unknown as { name?: unknown; value?: unknown };
            const key = typeof member.name === 'string' ? member.name : typeof member.value === 'string' ? member.value : undefined;
            if (key === undefined)
            {
                // `{ [expr]: value }`: the key is computed at runtime
                if (!member || typeof member !== 'object' || !('type' in member))
                    return context.reportRecoverableError('Object literal keys must be names or strings', expression.loc);
                const keyResult = walker.emit(entry.member as unknown as ASTNode as LocatedASTNode, context, walker);
                if (!keyResult.success || !isValue(keyResult.output))
                    return keyResult.success ? context.reportRecoverableError('Computed object key did not produce a value', expression.loc) : keyResult;
                const dynamicKey = emitDynamicKey(context, keyResult.output);
                const computedValue = walker.emit(entry.source as unknown as ASTNode as LocatedASTNode, context, walker);
                if (!computedValue.success || !isValue(computedValue.output))
                    return computedValue.success ? context.reportRecoverableError('Computed property did not produce a value', expression.loc) : computedValue;
                const computedSemantic = typeContext ? getSemanticType(typeContext, entry.source as unknown as LocatedASTNode) : undefined;
                writePropertyByKey(context, object, dynamicKey, computedValue.output, computedSemantic);
                continue;
            }
            const valueResult = walker.emit(entry.source as unknown as ASTNode as LocatedASTNode, context, walker);
            if (!valueResult.success || !isValue(valueResult.output))
                return valueResult.success ? context.reportRecoverableError(`Property '${key}' did not produce a value`, expression.loc) : valueResult;
            const semantic = typeContext ? getSemanticType(typeContext, entry.source as unknown as LocatedASTNode) : undefined;
            // a property the contextual type declares as a union / `any` holds a tagged box
            const declared = (expression as { contextualType?: Type<any> }).contextualType;
            const declaredProperty = (expression as { declaredPropertyTypes?: Map<string, Type<any>> }).declaredPropertyTypes?.get(key) ?? declaredPropertyType(declared, key, typeContext);
            const declaredLowered = declaredProperty ? lowerSemanticType(declaredProperty, typeContext) : undefined;
            const boxed = declaredLowered?.kind === 'native' && isValuePointer(declaredLowered.native) ? boxValue(context, valueResult.output) : undefined;
            let storedValue: LLVMIRValue = valueResult.output;
            if (boxed)
                storedValue = cast(context, 'bitcast', boxed, slotType);
            writeProperty(context, object, key, storedValue, boxed ? undefined : semantic);
        }
        return context.pass(object);
    }
}



