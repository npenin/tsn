import { i32Type, u32Type, u8Type, type LLVMIRType } from "../../../../llvm-adapter/llvm-ir-ast.js";
import type { ExpressionLite } from "../../../../parser/expressions/index.js";
import type { TypeInferenceContext } from "../type-inference.js";
import type { NarrowingFact } from "./_narrowing.js";

// ─── Primitive types ───────────────────────────────────────────────
export type PrimitiveKind = "number" | "string" | "boolean" | "void" | 'bigint' | "null" | "undefined" | "never" | "unknown" | "any";

export interface PrimitiveType
{
    kind: "primitive";
    name: PrimitiveKind;
}

export interface NativeType<NativeKind>
{
    kind: "native";
    native: NativeKind;
}

export const numberType: PrimitiveType = { kind: 'primitive', name: 'number' }
export const stringType: PrimitiveType = { kind: 'primitive', name: 'string' }
export const booleanType: PrimitiveType = { kind: 'primitive', name: 'boolean' }
export const voidType: PrimitiveType = { kind: 'primitive', name: 'void' }
export const bigIntType: PrimitiveType = { kind: 'primitive', name: 'bigint' }
export const nullType: PrimitiveType = { kind: 'primitive', name: 'null' }
export const undefinedType: PrimitiveType = { kind: 'primitive', name: 'undefined' }
export const neverType: PrimitiveType = { kind: 'primitive', name: 'never' }
export const unknownType: PrimitiveType = { kind: 'primitive', name: 'unknown' }
export const anyType: PrimitiveType = { kind: 'primitive', name: 'any' }

export type IndirectType = { kind: 'indirect', from: string };

// ─── Literal types ─────────────────────────────────────────────────
export interface LiteralType<NativeKind>
{
    kind: "literal";
    parent: PrimitiveType | NativeType<NativeKind>;
    value: string | number | boolean;
}

// ─── Object / interface types ──────────────────────────────────────
export interface ObjectType<NativeKind>
{
    kind: "object";
    properties: Map<string | number | Symbol, PropertyDescriptor<NativeKind>>;
    callSignatures: FunctionType<NativeKind>[];
    indexSignature: { keyType: Type<NativeKind>; valueType: Type<NativeKind> } | undefined;
}

export interface PropertyDescriptor<NativeKind>
{
    type: Type<NativeKind>;
    optional: boolean;
    readonly: boolean;
}

// ─── Function types ────────────────────────────────────────────────
export interface FunctionType<NativeKind>
{
    kind: "function";
    typeParams?: TypeParam<NativeKind>[];
    params: ParamDescriptor<NativeKind>[];
    returnType: Type<NativeKind>;
}

export function isType(t: unknown): t is Type<any>
{
    return typeof t === 'object' && !!t && 'kind' in t && typeof t.kind === 'string';
}

export type BaseOperator<TNativeKind> = {
    operator: string,
    replace?(context: TypeInferenceContext<Type<TNativeKind>>, ...args: ExpressionLite[]): ExpressionLite,
    combine?<T>(...args: T[]): T,
    precedence: number,
    parsingModes: string[],
    follow?: RegExp,
    assignable?: boolean,
    narrow?(
        leftType: Type<TNativeKind>, rightType: Type<TNativeKind>,
        leftKey: string | undefined, rightKey: string | undefined,
    ): NarrowingFact<Type<TNativeKind>> | undefined,
} & FunctionType<TNativeKind> & ExpressionLite;

export type ImplicitOperator<TNativeKind> = BaseOperator<TNativeKind> & {
    type: 'implicit'
}

export type ExplicitOperator<TNativeKind> = BaseOperator<TNativeKind> & {
    type: 'explicit'
}
export type PrefixOperator<TNativeKind> = BaseOperator<TNativeKind> & {
    type: 'prefix',
    associativity: 'right',
}
export type SuffixOperator<TNativeKind> = BaseOperator<TNativeKind> & {
    type: 'suffix',
    associativity: 'left',
}

export type Associativity = 'left' | 'right';

export type InfixOperator<TNativeKind> = BaseOperator<TNativeKind> & {
    type: 'infix',
    commutative: boolean,
    associative: boolean,
    distributive: boolean,
    transitive?: boolean,
    precedence: number,
    associativity: Associativity,
    parsingModes: string[],
    shortCircuit?: 'whenTrue' | 'whenFalse';
}

export type Operator<TNativeKind> =
    ImplicitOperator<TNativeKind>
    | ExplicitOperator<TNativeKind>
    | PrefixOperator<TNativeKind>
    | SuffixOperator<TNativeKind>
    | InfixOperator<TNativeKind>;
// {
//     operator: string,
//     replace?(context: TypeInferenceContext<Type<TNativeKind>>, ...args: ExpressionLite[]): ExpressionLite,
//     commutative: boolean,
//     associative: boolean,
//     distributive: boolean,
//     transitive?: boolean
//     type: 'prefix' | 'infix' | 'suffix' | 'implicit' | 'explicit'
//     precedence: number,
//     associativity: Associativity,
//     parsingModes: string[]
// } & FunctionType<TNativeKind>;

export interface ParamDescriptor<NativeKind>
{
    name: string;
    type: Type<NativeKind>;
    optional?: boolean | undefined;
    rest?: boolean | undefined;
    parsingMode?: string;
}

// ─── Class types ───────────────────────────────────────────────────
export interface ClassType<NativeKind>
{
    kind: "class";
    name: string;
    typeParams: TypeParam<NativeKind>[];
    superClass: ClassType<NativeKind> | TypeReference<NativeKind> | undefined;
    interfaces: Type<NativeKind>[];
    instanceType: ObjectType<NativeKind>;   // the shape of `new C()`
    staticType: ObjectType<NativeKind>;     // the shape of `C` itself
    constructors: FunctionType<NativeKind>[];
}

export const ArrayClassType = {
    kind: 'class',
    name: 'Array',
    typeParams: [{ name: 'T' }],
    superClass: undefined,
    interfaces: [],
    constructors: [] as FunctionType<any>[],
    instanceType: {
        kind: 'object',
        callSignatures: [],
        indexSignature: {
            keyType: numberType,
            valueType: { kind: 'union', members: [{ kind: 'typeParam', name: 'T' }, undefinedType] },
        },
        properties: new Map<string, PropertyDescriptor<any>>([
            ['length', { type: numberType, optional: false, readonly: false }],
        ])
    },
    staticType: {
        kind: 'object',
        properties: new Map(),
        callSignatures: [],
        indexSignature: undefined
    }
} satisfies ClassType<LLVMIRType>;
ArrayClassType.constructors.push({
    kind: 'function',
    params: [{ name: 'length', optional: true, rest: false, type: numberType }],
    returnType: ArrayClassType
})

ArrayClassType.instanceType.properties.set('slice', {
    optional: false,
    readonly: false,
    type: {
        kind: 'function',
        params: [
            {
                name: 'start',
                optional: true,
                rest: false,
                type: numberType
            }, {
                name: 'end',
                optional: true,
                rest: false,
                type: numberType
            },
        ],
        returnType: { kind: 'typeRef', name: '', base: ArrayClassType, typeArgs: [{ kind: 'typeRef', name: 'T' }] }
    }
})

ArrayClassType.instanceType.properties.set('concat', {
    optional: false,
    readonly: false,
    type: {
        kind: 'function',
        params: [
            {
                name: 'others',
                optional: false,
                rest: true,
                type: { kind: 'typeRef', name: '', base: ArrayClassType, typeArgs: [{ kind: 'typeRef', name: 'T' }] }
            }
        ],
        returnType: { kind: 'typeRef', name: '', base: ArrayClassType, typeArgs: [{ kind: 'typeRef', name: 'T' }] }
    }
})
ArrayClassType.instanceType.properties.set('push', {
    optional: false, readonly: false, type: {
        kind: 'function',
        params: [{
            name: 'items',
            rest: true,
            optional: false,
            type: { kind: 'typeRef', name: 'T' },
        }],
        returnType: numberType
    }
})

export const TypedArrayClassType = {
    kind: 'class',
    constructors: [...ArrayClassType.constructors],
    superClass: { kind: 'typeRef', name: 'Array', base: ArrayClassType, typeArgs: [{ kind: 'typeRef', name: 'T' }] },
    instanceType: {
        properties: new Map(),
        callSignatures: [],
        indexSignature: undefined,
        kind: 'object',
    },
    interfaces: [],
    name: 'TypedArray<T>',
    staticType: ArrayClassType.staticType,
    typeParams: ArrayClassType.typeParams
} satisfies ClassType<PrimitiveKind>;

TypedArrayClassType.instanceType.properties.set('subarray', {
    optional: false,
    readonly: false,
    type: {
        kind: 'function',
        params: [
            {
                name: 'start',
                optional: true,
                rest: false,
                type: numberType
            }, {
                name: 'end',
                optional: true,
                rest: false,
                type: numberType
            },
        ],
        returnType: { kind: 'typeRef', base: TypedArrayClassType, typeArgs: [{ kind: 'typeRef', name: 'T' }] }
    }
})

export const StringClassType = {
    kind: "class",
    name: "String",
    typeParams: [],
    superClass: undefined,
    interfaces: [stringType],
    instanceType: {
        kind: "object",
        properties: new Map(
            [
                ["length" as const, { type: numberType, optional: false, readonly: true }],
                ["toString" as const, { type: { kind: "function", params: [], returnType: stringType }, optional: false, readonly: true }]
            ]
        ),
        callSignatures: [],
        indexSignature: undefined
    },
    staticType: {
        kind: "object",
        properties: new Map(
            [["concat" as const, { type: { kind: "function", params: [{ name: "str1", type: stringType, optional: false, rest: false }, { name: "str2", type: stringType, optional: false, rest: false }], returnType: stringType }, optional: false, readonly: true }]]
        ),
        callSignatures: [],
        indexSignature: undefined
    },
    constructors: []
} satisfies ClassType<PrimitiveKind>;

// ─── Generic / parameterized ──────────────────────────────────────
export interface TypeParam<NativeKind>
{
    name: string;
    constraint?: Type<NativeKind>;
    default?: Type<NativeKind>;
}

export interface ConditionalType<NativeKind>
{
    kind: "conditional";
    checkType: Type<NativeKind>;    // usually a bare TypeParamRef, e.g. { kind: 'typeParam', name: 'T' }
    extendsType: Type<NativeKind>;
    trueType: Type<NativeKind>;
    falseType: Type<NativeKind>;
}

export interface NarrowType<NativeKind>
{
    kind: "narrow";
    checkType: Type<NativeKind>;    // usually a bare TypeParamRef, e.g. { kind: 'typeParam', name: 'T' }
    trueType: Type<NativeKind>;
    falseType: Type<NativeKind>;
}

export interface TypeParamRef<NativeKind>
{           // reference to a type param in scope
    kind: "typeParam";
    name: string;
    constraint?: Type<NativeKind>;
}

// e.g. Array<T>, Map<K,V>
export interface GenericType<NativeKind>
{
    kind: "generic";
    base: Type<NativeKind>;
    args: Type<NativeKind>[];
}

// ─── Unions & intersections ───────────────────────────────────────
export interface UnionType<NativeKind> { kind: "union"; members: Type<NativeKind>[] }
export interface IntersectionType<NativeKind> { kind: "intersection"; members: Type<NativeKind>[] }

// ─── Tuple ────────────────────────────────────────────────────────
export interface TupleType<NativeKind>
{
    kind: "tuple";
    elements: { type: Type<NativeKind>; optional?: boolean | undefined; rest?: boolean | undefined }[];
}

// ─── Enum ─────────────────────────────────────────────────────────
export interface EnumType
{
    kind: "enum";
    name: string;
    members: Map<string, number | string>;
}

// ─── Reference (unresolved yet) ───────────────────────────────────
export interface TypeReference<NativeKind>
{
    kind: "typeRef";
    name: string;                 // e.g. "MyClass"
    base?: Type<NativeKind> | undefined;
    typeArgs?: Type<NativeKind>[] | undefined;
    modulePath?: string;          // filled in by import resolution
}

// ─── infer binder (inside a conditional's extendsType) ────────────
export interface InferType
{
    kind: "infer";
    name: string;
}

// ─── type predicate (custom type guard: `function isFoo(x): x is Foo`) ────
export interface PredicateType<NativeKind>
{
    kind: "predicate";
    paramName: string;       // which parameter this narrows, e.g. "value" in `value is Foo`
    type: Type<NativeKind>;  // the narrowed type when the predicate returns true
}
// ─── The master union ─────────────────────────────────────────────
export type Type<NativeKind> =
    | PrimitiveType
    | LiteralType<NativeKind>
    | NativeType<NativeKind>
    | ObjectType<NativeKind>
    | FunctionType<NativeKind>
    | ClassType<NativeKind>
    | TypeParamRef<NativeKind>
    | GenericType<NativeKind>
    | UnionType<NativeKind>
    | IntersectionType<NativeKind>
    | TupleType<NativeKind>
    | EnumType
    | TypeReference<NativeKind>
    | ConditionalType<NativeKind>
    | InferType
    | NarrowType<NativeKind>
    | PredicateType<NativeKind>
    ;

export const u8 = { kind: 'native', native: u8Type } satisfies NativeType<LLVMIRType>;
export const u32 = { kind: 'native', native: u32Type } satisfies NativeType<LLVMIRType>;
export const i32 = { kind: 'native', native: i32Type } satisfies NativeType<LLVMIRType>;

export const MandatoryType = { kind: 'typeRef', name: '##Mandatory' } satisfies Type<any>;

export const BuiltInTypes = {
    string: StringClassType,
    array: ArrayClassType,
    typedArray: TypedArrayClassType,
    unknown: unknownType,
    boolean: booleanType,
    number: numberType,
    any: anyType,
    undefined: undefinedType,
    u32: u32,
    i32: i32,
    u8: u8,
    [MandatoryType.name]: MandatoryType,
    Uint8Array: { kind: 'typeRef', name: 'Uint8Array', base: TypedArrayClassType, typeArgs: [u8] },
    true: { kind: 'literal', parent: booleanType, value: true },
    false: { kind: 'literal', parent: booleanType, value: false },
    isFinite: { kind: 'function', params: [{ name: 'input', optional: false, rest: false, type: numberType }], returnType: booleanType },
    Math: {
        kind: 'object',
        callSignatures: [],
        indexSignature: undefined,
        properties: new Map([
            ['max', {
                optional: false,
                readonly: false,
                type: {
                    kind: 'function',
                    params: [
                        { name: 'left', rest: false, optional: false, type: { kind: 'primitive', name: 'number' } },
                        { name: 'right', rest: false, optional: false, type: { kind: 'primitive', name: 'number' } },
                    ],
                    returnType: { kind: 'primitive', name: 'number' }
                }
            }],
            ['min', {
                optional: false,
                readonly: false,
                type: {
                    kind: 'function',
                    params: [
                        { name: 'left', rest: false, optional: false, type: { kind: 'primitive', name: 'number' } },
                        { name: 'right', rest: false, optional: false, type: { kind: 'primitive', name: 'number' } },
                    ],
                    returnType: { kind: 'primitive', name: 'number' }
                }
            }],
        ])
    }

} satisfies Record<string, Type<any>>;