import { ConstantExpressionPlugin } from './expressions/constant.js';
import { IdentifierExpressionPlugin } from './expressions/identifier.js';
import { AssignmentExpressionPlugin } from './expressions/assignment.js';
import { BinaryExpressionPlugin } from './expressions/binary.js';
import { TernaryExpressionPlugin } from './expressions/ternary.js';
import { UnaryExpressionPlugin } from './expressions/unary.js';
import { MemberExpressionPlugin } from './expressions/member.js';
import { CallExpressionPlugin } from './expressions/call.js';
import { InstantiateExpressionPlugin } from './expressions/instantiate.js';
import { LiteralExpressionPlugin } from './expressions/new.js';
import { SpreadExpressionPlugin } from './expressions/spread.js';
import { LambdaExpressionPlugin } from './expressions/lambda.js';
import { FunctionExpressionPlugin } from './expressions/function.js';
import { TaggedTemplateExpressionPlugin } from './expressions/tagged-template.js';
import { GenericExpressionPlugin } from './expressions/generic.js';
import { CommentExpressionPlugin } from './expressions/comment.js';
import { JavaScriptBlockStatementPlugin } from './statements/block.js';
import { VariableDeclarationStatementPlugin } from './statements/variable-declaration.js';
import { JavaScriptExpressionStatementPlugin } from './statements/expression-statement.js';
import { JavaScriptReturnStatementPlugin } from './statements/return.js';
import { IfStatementPlugin } from './statements/if.js';
import { WhileStatementPlugin } from './statements/while.js';
import { DoWhileStatementPlugin } from './statements/do-while.js';
import { JavaScriptTryStatementPlugin } from './statements/try.js';
import { ForStatementPlugin } from './statements/for.js';
import { SwitchStatementPlugin } from './statements/switch.js';
import { JavaScriptBreakStatementPlugin } from './statements/break.js';
import { JavaScriptContinueStatementPlugin } from './statements/continue.js';
import { FunctionDeclarationStatementPlugin } from './statements/function-declaration.js';
import { ImportDeclarationStatementPlugin } from './statements/import-declaration.js';
import { InterfaceDeclarationStatementPlugin } from './statements/interface-declaration.js';
import { TypeAliasDeclarationStatementPlugin } from './statements/type-alias-declaration.js';
import { ClassDeclarationStatementPlugin } from './statements/class-declaration.js';
import { EnumDeclarationStatementPlugin } from './statements/enum-declaration.js';
import { ExportDeclarationStatementPlugin } from './statements/export-declaration.js';
import { JavaScriptFunctionDeclarationPlugin } from './declarations/function.js';
import { InterfaceDeclarationPlugin } from './declarations/interface.js';
import { JavaScriptTypeAliasDeclarationPlugin } from './declarations/type-alias.js';
import { EnumDeclarationPlugin } from './declarations/enum.js';
import { ClassDeclarationPlugin } from './declarations/class.js';
import { JavaScriptVariableDeclarationPlugin } from './declarations/variable.js';
import { ImportDeclarationPlugin } from './declarations/import.js';
import { JavaScriptExportDeclarationPlugin } from './declarations/export.js';

import type { JavaScriptEmitPlugin } from '../emit-plugin.js';

/** one plugin per kind of node: expressions and statements print the code, declarations print the `.d.ts` */
export function createJavaScriptEmitPlugins(): JavaScriptEmitPlugin<any>[]
{
    return [
        new ConstantExpressionPlugin(),
        new IdentifierExpressionPlugin(),
        new AssignmentExpressionPlugin(),
        new BinaryExpressionPlugin(),
        new TernaryExpressionPlugin(),
        new UnaryExpressionPlugin(),
        new MemberExpressionPlugin(),
        new CallExpressionPlugin(),
        new InstantiateExpressionPlugin(),
        new LiteralExpressionPlugin(),
        new SpreadExpressionPlugin(),
        new LambdaExpressionPlugin(),
        new FunctionExpressionPlugin(),
        new TaggedTemplateExpressionPlugin(),
        new GenericExpressionPlugin(),
        new CommentExpressionPlugin(),

        new JavaScriptBlockStatementPlugin(),
        new VariableDeclarationStatementPlugin(),
        new JavaScriptExpressionStatementPlugin(),
        new JavaScriptReturnStatementPlugin(),
        new IfStatementPlugin(),
        new WhileStatementPlugin(),
        new DoWhileStatementPlugin(),
        new JavaScriptTryStatementPlugin(),
        new ForStatementPlugin(),
        new SwitchStatementPlugin(),
        new JavaScriptBreakStatementPlugin(),
        new JavaScriptContinueStatementPlugin(),
        new FunctionDeclarationStatementPlugin(),
        new ImportDeclarationStatementPlugin(),
        new InterfaceDeclarationStatementPlugin(),
        new TypeAliasDeclarationStatementPlugin(),
        new ClassDeclarationStatementPlugin(),
        new EnumDeclarationStatementPlugin(),
        new ExportDeclarationStatementPlugin(),

        new JavaScriptFunctionDeclarationPlugin(),
        new InterfaceDeclarationPlugin(),
        new JavaScriptTypeAliasDeclarationPlugin(),
        new EnumDeclarationPlugin(),
        new ClassDeclarationPlugin(),
        new JavaScriptVariableDeclarationPlugin(),
        new ImportDeclarationPlugin(),
        new JavaScriptExportDeclarationPlugin(),
    ];
}
