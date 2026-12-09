import { JavaScriptDeclarationPlugin } from '../../emit-plugin.js';
import { leadingComments, indentComment } from '../../comments.js';
import { declarationMemberName } from '../../syntax.js';
import { printedTypeName, typeParameters, declarationParameters } from '../../type-printer.js';
import type { ClassDeclaration } from '../../../../parser/statements/index.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class ClassDeclarationPlugin extends JavaScriptDeclarationPlugin<Located & ClassDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & ClassDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'class-declaration';
    }

    emit(node: Located & ClassDeclaration<unknown>, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const declaration = node;
        const parameterProperties = declaration.constructor?.parameters.flatMap(parameter =>
        {
            if (!parameter.propertyModifiers || typeof parameter.name !== 'string'
                || declaration.properties.some(property => property.name === parameter.name))
                return [];
            const modifiers = parameter.propertyModifiers;
            const visibility = modifiers.visibility && modifiers.visibility !== 'public' ? `${modifiers.visibility} ` : '';
            return [`${visibility}${modifiers.isReadonly ? 'readonly ' : ''}${declarationMemberName(parameter.name)}: ${printedTypeName(parameter.declaredType)};`];
        }) ?? [];
        const members = [
            ...declaration.properties.map(property => ({
                loc: property.loc,
                text: `${property.readonly ? 'readonly ' : ''}${declarationMemberName(property.name)}${property.optional ? '?' : ''}: ${printedTypeName(property.type)};`,
            })),
            ...(declaration.constructor ? [{
                loc: declaration.constructor.loc,
                text: `constructor(${declarationParameters(declaration.constructor.parameters)});`,
            }] : []),
            ...declaration.accessors.map(accessor => ({
                loc: accessor.loc,
                text: accessor.kind === 'get'
                    ? `${accessor.visibility !== 'public' ? `${accessor.visibility} ` : ''}${accessor.static ? 'static ' : ''}get ${declarationMemberName(accessor.name)}(): ${printedTypeName(accessor.returnType ?? accessor.type)};`
                    : `${accessor.visibility !== 'public' ? `${accessor.visibility} ` : ''}${accessor.static ? 'static ' : ''}set ${declarationMemberName(accessor.name)}(${declarationParameters(accessor.parameters ?? [])});`,
            })),
            ...declaration.methods.map(method => ({
                loc: method.loc,
                text: `${declarationMemberName(method.name)}${typeParameters(method.generic)}(${declarationParameters(method.parameters)}): ${printedTypeName(method.returnType)};`,
            })),
        ].sort((left, right) => (left.loc?.start.offset ?? Number.MAX_SAFE_INTEGER) - (right.loc?.start.offset ?? Number.MAX_SAFE_INTEGER));
        const lines = parameterProperties.map(member => `    ${member}`);
        let previousEnd = declaration.loc?.start.offset ?? 0;
        for (const member of members)
        {
            const start = member.loc?.start.offset ?? previousEnd;
            for (const comment of leadingComments(sourceText, commentTokens, previousEnd, start, undefined, false))
                lines.push(...indentComment(comment, '    '));
            lines.push(`    ${member.text}`);
            previousEnd = member.loc?.end.offset ?? start;
        }
        return context.pass(`export declare class ${declaration.name}${typeParameters(declaration.types)}${declaration.extends ? ` extends ${root.expression(declaration.extends, context)}` : ''} {\n${lines.join('\n')}\n}`);
    }
}
