/**
 * TypeScript Extension
 * 
 * Provides TypeScript/ECMAScript features:
 * - Member access (. operator)
 * - Indexer access ([] operator)
 * - Call expressions (function calls)
 * - New expressions (constructor calls)
 * - Type casting (as operator)
 * - Non-null assertion (! operator)
 * - Bitwise operators: &, |, ^, ~
 * - Increment/Decrement: ++, --
 * - ECMAScript operators: typeof, void, delete, instanceof, ?.
 * - String literals: single-quoted, backtick
 * - Statements: class, interface, type alias, enum, import, export
 */

// String plugins
import { SingleQuotedStringPlugin, BacktickStringPlugin } from '../parser/plugins/string-plugin.js';

// Member access and call expressions
import { MemberPlugin } from '../parser/plugins/member-plugin.js';
import { IndexerPlugin } from '../parser/plugins/indexer-plugin.js';
import { CallPlugin } from '../parser/plugins/call-plugin.js';
import { TernaryPlugin } from '../parser/plugins/ternary-plugin.js';
import { NewPlugin } from '../parser/plugins/new-plugin.js';
// import { AsOperatorPlugin } from '../parser/plugins/as-operator-plugin.js';
import { NonNullAssertionPlugin } from '../parser/plugins/non-null-assertion-plugin.js';
import { operators as stringOperators } from '../compiler/plugins/ecmascript-base/string.js'
import { operators as booleanOperators } from "../compiler/plugins/ecmascript-base/boolean.js";
import { operator as intersectionOperator } from "../parser/plugins/type/intersection-plugin.js";
import { operator as unionOperator } from "../parser/plugins/type/union-plugin.js";
import { operators as narrowingOperators } from '../compiler/semantic/plugins/type-inference/_narrowing.js'

// Bitwise operators
// import { BitwiseAndOperatorPlugin } from '../compiler/plugins/operators/bitwise-and.js';
// import { BitwiseOrOperatorPlugin } from '../compiler/plugins/operators/bitwise-or.js';
// import { BitwiseXorOperatorPlugin } from '../compiler/plugins/operators/bitwise-xor.js';
// import { BitwiseNotOperatorPlugin } from '../compiler/plugins/operators/bitwise-not.js';

// Increment/Decrement
// import { PreIncrementOperatorPlugin, PostIncrementOperatorPlugin } from '../compiler/plugins/operators/increment.js';
// import { PreDecrementOperatorPlugin, PostDecrementOperatorPlugin } from '../compiler/plugins/operators/decrement.js';

// ECMAScript operators
import { TypeofOperatorPlugin } from '../compiler/plugins/ecmascript/typeof-operator.js';
import { VoidOperatorPlugin } from '../compiler/plugins/ecmascript/void-operator.js';
import { DeleteOperatorPlugin } from '../compiler/plugins/ecmascript/delete-operator.js';
// import { OptionalChainingPlugin } from '../compiler/plugins/ecmascript/optional-chaining.js';
// import { MandatoryPlugin, MandatoryChainingPlugin } from '../compiler/plugins/ecmascript/mandatory-chaining.js';
// import { InstanceofOperatorPlugin } from '../compiler/plugins/operators/instanceof.js';

// Statement plugins
import { ClassDeclarationPlugin } from '../compiler/plugins/statements/class-declaration.js';
import { ClassPropertyPlugin } from '../compiler/plugins/statements/class-property.js';
import { ClassMethodPlugin } from '../compiler/plugins/statements/class-method.js';
import { ClassAccessorPlugin } from '../compiler/plugins/statements/class-accessor.js';
import { InterfaceDeclarationPlugin } from '../compiler/plugins/ecmascript/interface-declaration.js';
import { TypeAliasDeclarationPlugin } from '../compiler/plugins/ecmascript/type-alias-declaration.js';
import { EnumDeclarationPlugin } from '../compiler/plugins/statements/enum-declaration.js';
import { ImportDeclarationPlugin } from '../compiler/plugins/statements/import-declaration.js';
import { ExportDeclarationPlugin } from '../compiler/plugins/statements/export-declaration.js';
import type { Extension } from '../shared/extension-loader.js';
import { MultiLineComment, SingleLineComment } from '../compiler/plugins/ecmascript/comment.js';
import { TypeNamePlugin } from '../parser/plugins/type/named-type-plugin.js';
// import { TypeUnionPlugin } from '../parser/plugins/type/union-plugin.js';
import { TypeParenthesisPlugin } from '../parser/plugins/parenthesis-plugin.js';
import { ArrayTypePlugin } from '../parser/plugins/type/array-plugin.js';
import { NewArrayPlugin, NewObjectPlugin } from '../parser/plugins/json-plugin.js';

import { AsExpressionWalkerPlugin, InstantiateExpressionWalkerPlugin } from '../compiler/semantic/plugins/expressions/AsExpressionWalkerPlugin.js';
import { TernaryWalkerPlugin } from '../compiler/semantic/plugins/expressions/TernaryWalkerPlugin.js';
import { AsOperatorWalkerPlugin, CallWalkerPlugin, MemberWalkerPlugin } from '../compiler/semantic/plugins/parser/index.js';
import { TypeAliasDeclarationWalkerPlugin } from '../compiler/semantic/plugins/statements/TypeAliasDeclarationWalkerPlugin.js';
import { InterfaceDeclarationWalkerPlugin } from '../compiler/semantic/plugins/statements/InterfaceDeclarationWalkerPlugin.js';
import { EnumDeclarationWalkerPlugin } from '../compiler/semantic/plugins/statements/EnumDeclarationWalkerPlugin.js';
import { ExportDeclarationWalkerPlugin } from '../compiler/semantic/plugins/statements/ExportDeclarationWalkerPlugin.js';
import { ImportDeclarationWalkerPlugin } from '../compiler/semantic/plugins/statements/ImportDeclarationWalkerPlugin.js';
import { ClassAccessorWalkerPlugin, ClassDeclarationWalkerPlugin, ClassPropertyWalkerPlugin } from '../compiler/semantic/plugins/statements/ClassDeclarationWalkerPlugin.js';
// import { ArrayTypeExpressionWalkerPlugin, TypeExpressionWalkerPlugin, UnionTypeExpressionWalkerPlugin } from '../compiler/semantic/plugins/index.js';
import { NewExpressionWalkerPlugin } from '../compiler/semantic/plugins/expressions/NewExpressionWalkerPlugin.js';
import { CommentWalkerPlugin } from '../compiler/semantic/plugins/expressions/comment-walker-plugin.js';
// import { CoalescingEmitPlugin } from '../compiler/llvm/plugins/operators/coalescing-emit.js';
import { TypeInferenceAnalyzer } from '../compiler/index.js';
// import { SatisfiesOperatorPlugin } from '../parser/plugins/satisfies-operator-plugin.js';
import { TypeGenericPlugin } from '../parser/plugins/type/generic-plugin.js';
// import { TypeIntersectionPlugin } from '../parser/plugins/type/intersection-plugin.js';
import { TypeNewObjectPlugin } from '../parser/plugins/type/json-plugin.js';
import { operatorPlugin } from '../shared/operator-registry.js';
import { ExpressionType, TernaryExpression, type ExpressionLite } from '../parser/expressions/index.js';
import type { Located } from '../shared/extensions.js';
import { MandatoryType, neverType, nullType, undefinedType, type UnionType } from '../compiler/semantic/plugins/type-inference/_types.js';
import { typesEqual } from '../compiler/semantic/plugins/type-inference/_type-match.js';

/**
 * TypeScript extension - TypeScript/ECMAScript language features.
 */
export const TypeScriptExtension: Extension<any> = {
    metadata: {
        name: 'typescript',
        version: '1.0.0',
        description: 'TypeScript/ECMAScript features: classes, interfaces, member access, etc.',
    },
    /**
     * Return all TypeScript extension plugins.
     */
    plugins: [
        new CommentWalkerPlugin(),
        // String literals
        new SingleQuotedStringPlugin(),
        new BacktickStringPlugin(),
        operatorPlugin(...stringOperators),
        operatorPlugin(...booleanOperators),
        // Member access and calls
        new MemberPlugin(),
        new IndexerPlugin(),
        new CallPlugin(),
        new TernaryPlugin(),
        new NewPlugin(),
        operatorPlugin({
            operator: 'as',
            type: 'infix',
            associativity: 'left',
            parsingModes: ['expressions'],
            precedence: 5,
            kind: 'function',
            associative: false,
            commutative: false,
            distributive: false,
            typeParams: [
                { name: 'TIn' },
                { name: 'TOut' }
            ],
            params: [
                {
                    name: 'operand',
                    type: {
                        kind: 'typeRef',
                        name: 'TIn',
                    },
                    optional: false,
                    rest: false,
                },
                {
                    name: 'type',
                    type: {
                        kind: 'typeRef',
                        name: 'TOut'
                    },
                    optional: false,
                    rest: false,
                    parsingMode: 'type',
                }
            ],
            returnType: {
                kind: 'typeRef',
                name: 'TOut',
            }
        }, {
            operator: 'satisfies',
            type: 'infix',
            associativity: 'left',
            parsingModes: ['expressions'],
            precedence: 5,
            kind: 'function',
            associative: false,
            commutative: false,
            distributive: false,
            typeParams: [
                { name: 'TIn' },
                { name: 'TOut' }
            ],
            params: [
                {
                    name: 'operand',
                    type: {
                        kind: 'typeRef',
                        name: 'TIn',
                    },
                    optional: false,
                    rest: false,
                },
                {
                    name: 'type',
                    type: {
                        kind: 'typeRef',
                        name: 'TOut'
                    },
                    optional: false,
                    rest: false,
                    parsingMode: 'type',
                }
            ],
            returnType: {
                kind: 'typeRef',
                name: 'TOut',
            }
        },
            {
                operator: '??',
                type: 'infix',
                associativity: 'left',
                parsingModes: ['expressions'],
                precedence: 5,
                associative: false,
                commutative: false,
                distributive: false,
                kind: 'function',
                typeParams: [
                    { name: 'T1' },
                    { name: 'T2' }
                ],
                params: [{
                    name: 'left',
                    type: { kind: 'typeRef', name: 'T1' },
                    optional: false,
                    rest: false
                }, {
                    name: 'right',
                    type: { kind: 'typeRef', name: 'T2' },
                    optional: false,
                    rest: false
                }],
                returnType: { kind: 'intersection', members: [{ kind: 'typeRef', name: 'T1' }, { kind: 'typeRef', name: 'T2' }] },
                replace(_context, left: Located & ExpressionLite, right: Located & ExpressionLite): Located & ExpressionLite
                {
                    return {
                        type: ExpressionType.TernaryExpression,
                        operator: '?:',
                        first: left,
                        second: left,
                        third: right,
                        loc: { start: left.loc.start, end: right.loc.end }
                    } as Located & TernaryExpression<Located & ExpressionLite>
                }
            },
            {
                operator: 'as',
                type: 'infix',
                associativity: 'left',
                parsingModes: ['expressions'],
                precedence: 5,
                kind: 'function',
                associative: false,
                commutative: false,
                distributive: false,
                typeParams: [
                    { name: 'TIn' },
                ],
                params: [
                    {
                        name: 'operand',
                        type: {
                            kind: 'typeRef',
                            name: 'TIn',
                        },
                        optional: false,
                        rest: false,
                    },
                    {
                        name: 'type',
                        type: MandatoryType,
                        parsingMode: 'type',
                        optional: false,
                        rest: false
                    }
                ],
                replace(context, left)
                {
                    const type = context.getType(left)!;

                    if (type)
                    {
                        switch (type.kind)
                        {
                            case 'union': {
                                const newType = {
                                    kind: 'union',
                                    members: type.members.filter(t => !typesEqual(t, undefinedType) && !typesEqual(t, nullType))
                                } satisfies UnionType<any>;
                                if (newType.members.length === 1)
                                    context.setType(left, newType.members[0]!);
                                else
                                    context.setType(left, newType);

                                break;
                            }
                            default:
                                debugger;
                        }
                    }
                    return left;
                },
                returnType: {
                    kind: 'conditional',
                    checkType: { kind: 'typeRef', name: 'TIn' },
                    extendsType: undefinedType,
                    trueType: neverType,
                    falseType: { kind: 'typeRef', name: 'TIn' }
                }
            },
            intersectionOperator,
            unionOperator,
            ...narrowingOperators,
        ),
        // new AsOperatorPlugin(),
        // new SatisfiesOperatorPlugin(),
        new NonNullAssertionPlugin(),
        // Bitwise operators
        // new BitwiseAndOperatorPlugin(),
        // new BitwiseOrOperatorPlugin(),
        // new BitwiseXorOperatorPlugin(),
        // new BitwiseNotOperatorPlugin(),
        // // Increment/Decrement
        // new PreIncrementOperatorPlugin(),
        // new PostIncrementOperatorPlugin(),
        // new PreDecrementOperatorPlugin(),
        // new PostDecrementOperatorPlugin(),
        // ECMAScript operators
        new TypeofOperatorPlugin(),
        new VoidOperatorPlugin(),
        new DeleteOperatorPlugin(),
        // new OptionalChainingPlugin(),
        // // new MandatoryChainingPlugin(),
        // // new MandatoryPlugin(),
        // new InstanceofOperatorPlugin(),
        // TypeScript statements
        new ClassDeclarationPlugin(),
        new ClassPropertyPlugin(),
        new ClassMethodPlugin(),
        new ClassAccessorPlugin(),
        new InterfaceDeclarationPlugin(),
        new TypeAliasDeclarationPlugin(),
        new EnumDeclarationPlugin(),
        new ImportDeclarationPlugin(),
        new ExportDeclarationPlugin(),
        new SingleLineComment(),
        new MultiLineComment(),
        new TypeNamePlugin(),
        new TypeGenericPlugin(),
        // new TypeUnionPlugin(),
        // new TypeIntersectionPlugin(),
        new TypeParenthesisPlugin(),
        new TypeNewObjectPlugin(),
        new ArrayTypePlugin<any>(),
        new NewArrayPlugin(),
        new NewObjectPlugin(),

        new CallWalkerPlugin(),
        new MemberWalkerPlugin(),
        new AsOperatorWalkerPlugin(),
        new AsExpressionWalkerPlugin(),
        new TernaryWalkerPlugin(),

        new ClassDeclarationWalkerPlugin(),
        new ClassPropertyWalkerPlugin(),
        new ClassAccessorWalkerPlugin(),
        new InterfaceDeclarationWalkerPlugin(),
        new TypeAliasDeclarationWalkerPlugin(),
        new EnumDeclarationWalkerPlugin(),
        new ImportDeclarationWalkerPlugin(),
        new ExportDeclarationWalkerPlugin(),
        // new TypeExpressionWalkerPlugin(TypeKind.Function),
        // new TypeExpressionWalkerPlugin(TypeKind.Generic),
        // new TypeExpressionWalkerPlugin(TypeKind.Pointer),
        // new TypeExpressionWalkerPlugin(TypeKind.Primitive),
        // new TypeExpressionWalkerPlugin(TypeKind.Reference),
        // new TypeExpressionWalkerPlugin(TypeKind.Struct),
        // new TypeExpressionWalkerPlugin(TypeKind.Void),
        // new UnionTypeExpressionWalkerPlugin(),
        // new ArrayTypeExpressionWalkerPlugin(),
        new InstantiateExpressionWalkerPlugin(),
        new NewExpressionWalkerPlugin(),
        // new CoalescingEmitPlugin(),

        new TypeInferenceAnalyzer(),
    ]
};

