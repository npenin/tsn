import { isBytePointer, isPointer } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { LLVMIRFunctionType, LLVMIRStructType, LLVMIRType } from "../../../../llvm-adapter/llvm-ir-ast.js";

const _typeIds = new WeakMap<object, number>();
let _nextId = 0;

function tid(t: object): number
{
    let id = _typeIds.get(t);
    if (id === undefined) { id = _nextId++; _typeIds.set(t, id); }
    return id;
}

type Seen = Set<string>;
function pair(a: LLVMIRType, b: LLVMIRType): string { return `${tid(a)}:${tid(b)}`; }
function mkSeen(): Seen { return new Set(); }

export enum MatchScore
{
    Incompatible = -1,
    Coercion = 0,
    Subtype = 1,
    Exact = 2,
}

export function llvmScoreArgAgainstParam(arg: LLVMIRType | undefined, param: LLVMIRType): MatchScore
{
    if (!arg) return MatchScore.Incompatible;
    if (llvmTypesEqual(arg, param)) return MatchScore.Exact;
    if (llvmIsAssignableTo(arg, param)) return MatchScore.Subtype;
    if (llvmIsImplicitlyConvertible(arg, param)) return MatchScore.Coercion;
    return MatchScore.Incompatible;
}

type MatchResult = { fn: LLVMIRFunctionType; totalScore: number };

function tryMatchCandidate(fn: LLVMIRFunctionType, args: LLVMIRType[]): MatchResult | null
{
    let totalScore = 0;

    for (let i = 0; i < args.length; i++)
    {
        const param = fn.parameters[i];
        if (!param) return null; // too many args

        const score = llvmScoreArgAgainstParam(args[i], param.type);
        if (score === MatchScore.Incompatible) return null;

        totalScore += score;
    }

    return { fn, totalScore };
}

const integerKinds = ['i1', 'i8', 'i16', 'i32', 'i64', 'i128'] as const;
const floatKinds = ['float', 'double'] as const;
const integerRank = new Map<LLVMIRType['kind'], number>(integerKinds.map((kind, index) => [kind, index]));
const floatRank = new Map<LLVMIRType['kind'], number>(floatKinds.map((kind, index) => [kind, index]));

function isIntegerKind(kind: string): kind is typeof integerKinds[number]
{
    return integerKinds.includes(kind as any);
}

function isFloatKind(kind: string): kind is typeof floatKinds[number]
{
    return floatKinds.includes(kind as any);
}

export function llvmTypesEqual(a: LLVMIRType, b: LLVMIRType, seen: Seen = mkSeen()): boolean
{
    if (a === b) return true;
    // the same `i8*` in the IR, whatever it holds
    if (isBytePointer(a) && isBytePointer(b)) return true;
    if (a.kind !== b.kind) return false;

    const key = pair(a, b);
    if (seen.has(key)) return true;
    seen.add(key);

    switch (a.kind)
    {
        case 'void':
        case 'i1':
        case 'i8':
        case 'i16':
        case 'i32':
        case 'i64':
        case 'i128':
        case 'u8':
        case 'u16':
        case 'u32':
        case 'u64':
        case 'u128':
        case 'float':
        case 'double':
        case 'cstring':
        case 'opaque':
        case 'vararg':
        case 'jsvalue':
            return true;
        case 'ptr':
            return llvmTypesEqual(a.to, (b as any).to, seen);
        case 'array':
            return a.count === (b as any).count
                && llvmTypesEqual(a.elementType, (b as any).elementType, seen);
        case 'type':
        {
            const aFields = (a as any).fields as LLVMIRType[], bFields = (b as any).fields as LLVMIRType[];
            return aFields.length === bFields.length
                && aFields.every((field, index) => llvmTypesEqual(field, bFields[index]!, seen));
        }
        case 'struct':
        {
            const aFields = (a as any).fields as Map<string, LLVMIRType>, bFields = (b as any).fields as Map<string, LLVMIRType>;
            return a.name === (b as any).name
                && aFields.size === bFields.size
                && [...aFields.entries()].every(([name, field]) => llvmTypesEqual(field, bFields.get(name)!, seen));
        }
        case 'function':
            return a.parameters.length === (b as any).parameters.length
                && llvmTypesEqual(a.returnType, (b as any).returnType, seen)
                && a.parameters.every((param, index) => llvmTypesEqual(param.type, (b as any).parameters[index].type, seen));
    }
}

export function llvmIsAssignableTo(source: LLVMIRType, target: LLVMIRType, seen: Seen = mkSeen()): boolean
{
    if (llvmTypesEqual(source, target, seen)) return true;

    if (source.kind === 'ptr' && target.kind === 'ptr')
        return llvmTypesEqual(source.to, target.to, seen);

    if (source.kind === 'array' && target.kind === 'array')
        return source.count === target.count && llvmTypesEqual(source.elementType, target.elementType, seen);

    if (source.kind === 'type' && target.kind === 'type')
        return source.fields.length === target.fields.length
            && source.fields.every((field, index) => llvmTypesEqual(field, target.fields[index]!, seen));

    if (source.kind === 'struct' && target.kind === 'struct')
        return source.name === target.name
            && source.fields.size === target.fields.size
            && [...source.fields.entries()].every(([name, field]) => llvmTypesEqual(field, target.fields.get(name)!, seen));

    if (source.kind === 'function' && target.kind === 'function')
        return source.parameters.length === target.parameters.length
            && llvmTypesEqual(source.returnType, target.returnType, seen)
            && source.parameters.every((param, index) => llvmTypesEqual(param.type, target.parameters[index]!.type, seen));

    return false;
}

export function llvmIsImplicitlyConvertible(source: LLVMIRType, target: LLVMIRType): boolean
{
    if (isPointer(source) || isPointer(target)) return false;
    if (source.kind === 'array' || target.kind === 'array') return false;
    if (source.kind === 'struct' || target.kind === 'struct') return false;
    if (source.kind === 'type' || target.kind === 'type') return false;
    if (source.kind === 'function' || target.kind === 'function') return false;

    if (isIntegerKind(source.kind) && isIntegerKind(target.kind))
        return integerRank.get(source.kind)! < integerRank.get(target.kind)!;

    if (isFloatKind(source.kind) && isFloatKind(target.kind))
        return floatRank.get(source.kind)! < floatRank.get(target.kind)!;

    return false;
}

function isArityCompatible(fn: LLVMIRFunctionType, argCount: number): boolean
{
    return argCount === fn.parameters.length;
}

export function llvmFindOverload(
    functions: LLVMIRFunctionType[],
    ...args: LLVMIRType[]
): LLVMIRFunctionType
{
    const candidates = functions.filter(f => isArityCompatible(f, args.length));
    const matches: MatchResult[] = candidates
        .map(f => tryMatchCandidate(f, args))
        .filter((r): r is MatchResult => r !== null);

    if (matches.length === 0)
        throw new Error(`OverloadNotFoundError: ${JSON.stringify(args)}`);

    matches.sort((a, b) => b.totalScore - a.totalScore);
    if (matches.length > 1 && matches[0]!.totalScore === matches[1]!.totalScore)
        throw new Error(`AmbiguousOverloadError: ${JSON.stringify(matches.map(m => m.fn))}`);

    return matches[0]!.fn;
}
