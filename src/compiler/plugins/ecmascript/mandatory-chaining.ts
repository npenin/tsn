// /**
//  * Optional chaining (?.) as a postfix operator producing a member access marked optional.
//  */
// import { SuffixParserPlugin } from '../../../parser/plugins/suffix-plugin.js';
// import type { ExpressionLite } from '../../../parser/expressions/expression.js';
// import { MemberExpression } from '../../../parser/expressions/member-expression.js';
// import { IdentifierExpression } from '../../../parser/expressions/identifier-expression.js';
// import type { Parser, StringCursor } from '../../../parser/parser.js';
// import { Token } from '../../../parser/helpers/token.js';
// import type { ParseContext } from '../../../pipeline/types.js';
// import type { Located } from '../../../shared/extensions.js';
// import type { AsExpression } from '../../../parser/plugins/as-operator-plugin.js';
// import type { Type } from '../../semantic/plugins/type-inference/_types.js';


// const MandatoryChainingToken = new Token('!.');
// const MandatoryToken = new Token('!')

// export const MandatoryType = { kind: 'typeRef', name: '##Mandatory' } satisfies Type<any>;

// export class MandatoryPlugin<NativeKind> extends SuffixParserPlugin<MemberExpression<any, any, any>, Type<NativeKind>>
// {
//     constructor()
//     {
//         super(MandatoryToken);
//     }

//     parse(source: StringCursor, context: ParseContext, parser: Parser<Type<NativeKind>>, previous?: Located & ExpressionLite)
//     {
//         if (!previous)
//         {
//             return context.reportRecoverableError(`Mandatory requires a target`, source.getPosition());
//         }

//         this.operator.parse(source, /\s/);

//         return context.pass({
//             type: 'binary',
//             operator: 'as',
//             left: previous,
//             right: { name: '##Mandatory', type: 'type-expression', internalType: MandatoryType }
//         } as AsExpression<Type<NativeKind>>);
//     }

// }

// export class MandatoryChainingPlugin<NativeKind> extends SuffixParserPlugin<MemberExpression<any, any, any>, Type<NativeKind>>
// {
//     constructor()
//     {
//         super(MandatoryChainingToken);
//     }

//     parse(source: StringCursor, context: ParseContext, parser: Parser<Type<NativeKind>>, previous?: Located & ExpressionLite)
//     {
//         if (!previous)
//         {
//             return context.reportRecoverableError(`Optional chaining requires a target`, source.getPosition());
//         }

//         this.operator.parse(source);
//         source.skipWhitespace();

//         // Parse identifier member
//         const memberName = parser.readIdentifier(source);
//         if (!memberName)
//         {
//             return context.reportRecoverableError(`Expected property name after ${this.operator.value}`, source.getPosition());
//         }
//         const member = new IdentifierExpression(memberName);

//         // Build optional member expression
//         return context.pass(
//             {
//                 type: 'binary',
//                 operator: 'as',
//                 left: Object.assign(new MemberExpression(previous as any, member, false), { loc: { start: previous.loc, end: source.getPosition() } }),
//                 right: { name: '##Mandatory', type: 'type-expression', internalType: MandatoryType }
//             } as AsExpression<Type<NativeKind>>
//         );
//     }

// }
