import { AssignmentExpression } from '../../parser/expressions/assignment-expression.js';
import { ExpressionType } from '../../parser/expressions/expression-type.js';
import { TypedLambdaExpression } from '../../parser/expressions/lambda-expression.js';
import { UnaryExpression } from '../../parser/expressions/unary-expression.js';
import { commentsBetween } from './comments.js';
import type { BlockStatement, FunctionDeclaration } from '../../parser/statements/index.js';
import type { JavaScriptContext } from './context.js';
import type { JavaScriptCodeGenerator } from './code-generator.js';
import type { SourceCommentToken } from './source-map.js';

export function hasExpressionType(node: unknown, type: ExpressionType | 'spread'): boolean
{
    return !!node && typeof node === 'object' && 'type' in node && node.type === type;
}

export function literalPropertyName(node: unknown): string | undefined
{
    if (node && typeof node === 'object' && 'value' in node && typeof node.value === 'string')
        return node.value;
}

export function isIdentifierName(name: string): boolean
{
    return /^[A-Za-z_$][\w$]*$/.test(name);
}

export function isArrowFunction(node: unknown): boolean
{
    return !!node && typeof node === 'object'
        && (('type' in node && node.type === 'function-declaration' && 'isArrow' in node && node.isArrow === true)
            || node instanceof TypedLambdaExpression
            || hasExpressionType(node, ExpressionType.LambdaExpression));
}

export function classMemberName(name: string): string
{
    return name.startsWith('#') || isIdentifierName(name) ? name : `[${JSON.stringify(name)}]`;
}

export function declarationMemberName(name: string): string
{
    return isIdentifierName(name) ? name : JSON.stringify(name);
}

export function sourceStringLiteral(value: string, node: unknown, sourceText?: string, commentTokens: readonly SourceCommentToken[] = []): string
{
    if (sourceText && node && typeof node === 'object' && 'loc' in node)
    {
        const loc = node.loc as { start?: { offset?: number }; end?: { offset?: number } } | undefined;
        const start = loc?.start?.offset;
        const end = loc?.end?.offset;
        if (start !== undefined && end !== undefined)
        {
            const token = commentTokens.find(item => item.type === 'string'
                && (item.start === start || item.start + 1 === start)
                && item.end === end);
            for (const raw of token ? [sourceText.slice(token.start, token.end)] : [])
            {
                const quote = raw[0];
                if ((quote === '\'' || quote === '"')
                    && raw.at(-1) === quote
                    && !raw.slice(1, -1).includes('\\')
                    && raw.slice(1, -1) === value)
                    return raw;
            }
        }
    }
    return JSON.stringify(value);
}

export function isBlockStatement(node: unknown): node is BlockStatement
{
    return !!node
        && typeof node === 'object'
        && 'statementKind' in node
        && node.statementKind === 'block'
        && 'statements' in node
        && Array.isArray(node.statements);
}

export function propertyAccess(root: JavaScriptCodeGenerator, context: JavaScriptContext, source: unknown, member: unknown, optional: boolean, computed = false): string
{
    const { sourceText, tokens: commentTokens } = context;
    const isPostfixUnary = (source instanceof UnaryExpression || hasExpressionType(source, ExpressionType.UnaryExpression))
        && (source as UnaryExpression).prefix === false;
    const sourceCode = isPostfixUnary
        ? `(${root.expression(source, context)})`
        : root.expression(source, context);
    const name = literalPropertyName(member);
    if (!computed && name !== undefined)
        return isIdentifierName(name)
            ? `${sourceCode}${optional ? '?.' : '.'}${name}`
            : `${sourceCode}${optional ? '?.' : ''}[${sourceStringLiteral(name, member, sourceText, commentTokens)}]`;
    return `${sourceCode}${optional ? '?.' : ''}[${root.expression(member, context)}]`;
}

export function parameters(items: FunctionDeclaration<unknown>['parameters'], root: JavaScriptCodeGenerator, context: JavaScriptContext): string
{
    return items.map(parameter =>
    {
        const name = typeof parameter.name === 'string' ? parameter.name : root.expression(parameter.name, context);
        const defaultValue = parameter.initializer ? ` = ${root.expression(parameter.initializer, context)}` : '';
        return `${parameter.rest ? '...' : ''}${name}${defaultValue}`;
    }).join(', ');
}

export function block(statement: BlockStatement, root: JavaScriptCodeGenerator, context: JavaScriptContext, prefixStatements: string[] = [], depth = 0): string
{
    const { sourceText, tokens: commentTokens } = context;
    const statements: string[] = [];
    let previousEnd = statement.loc?.start.offset ?? 0;
    for (const item of statement.statements)
    {
        const start = item.loc?.start.offset ?? previousEnd;
        statements.push(...commentsBetween(sourceText, commentTokens, previousEnd, start)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}\n`)));
        statements.push(`${root.statement(item, context, depth + 1)}\n`);
        previousEnd = item.loc?.end.offset ?? start;
    }
    if (statement.loc?.end.offset !== undefined)
        statements.push(...commentsBetween(sourceText, commentTokens, previousEnd, statement.loc.end.offset)
            .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}\n`)));
    const prefix = prefixStatements.map(item => `${'    '.repeat(depth + 1)}${item}\n`);
    const superCallIndex = statements.findIndex(item => item.trimStart().startsWith('super('));
    const insertionIndex = superCallIndex < 0 ? 0 : superCallIndex + 1;
    statements.splice(insertionIndex, 0, ...prefix);
    return `{\n${statements.join('')}${'    '.repeat(depth)}}`;
}

/** an assignment used as an operand keeps its parentheses */
export function assignmentOperand(child: unknown, root: JavaScriptCodeGenerator, context: JavaScriptContext): string
{
    const text = root.expression(child, context);
    return (child instanceof AssignmentExpression || hasExpressionType(child, ExpressionType.AssignmentExpression))
        && !(text.startsWith('(') && text.endsWith(')'))
        ? `(${text})`
        : text;
}
