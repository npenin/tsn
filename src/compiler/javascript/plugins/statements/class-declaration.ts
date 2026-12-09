import { JavaScriptStatementPlugin } from '../../emit-plugin.js';
import { commentsBetween } from '../../comments.js';
import { classMemberName, parameters, block } from '../../syntax.js';
import type { ClassDeclaration } from '../../../../parser/statements/index.js';
import type { ClassMethod } from '../../../../parser/statements/class-member-types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import type { PipelineRunResult } from '../../../../pipeline/types.js';
import type { JavaScriptContext } from '../../context.js';
import type { JavaScriptCodeGenerator } from '../../code-generator.js';

export class ClassDeclarationStatementPlugin extends JavaScriptStatementPlugin<Located & ClassDeclaration<unknown>>
{
    matches(node: LocatedASTNode): node is Located & ClassDeclaration<unknown>
    {
        return 'statementKind' in node && node.statementKind === 'class-declaration';
    }

    emit(node: Located & ClassDeclaration<unknown>, context: JavaScriptContext, root: JavaScriptCodeGenerator): PipelineRunResult<string>
    {
        const { sourceText, tokens: commentTokens } = context;
        const depth = context.depth;
        const pad = '    '.repeat(depth);
        const base = node.extends ? ` extends ${root.expression(node.extends, context)}` : '';
        const members: string[] = [];
        const classMembers: { offset: number; start: number; end: number; text: string }[] = [];
        for (const property of node.properties)
        {
            const start = property.loc?.start.offset;
            const end = property.loc?.end.offset;
            if (start !== undefined && end !== undefined)
                classMembers.push({
                    offset: start,
                    start,
                    end,
                    text: `${'    '.repeat(depth + 1)}${property.static ? 'static ' : ''}${classMemberName(property.name)}${property.initializer ? ` = ${root.expression(property.initializer, context)}` : ''};`,
                });
        }
        const constructor = node.constructor as ClassMethod<unknown> | undefined;
        for (const parameter of constructor?.parameters ?? [])
        {
            if (parameter.propertyModifiers && typeof parameter.name === 'string'
                && !node.properties.some(property => property.name === parameter.name))
                members.push(`${'    '.repeat(depth + 1)}${classMemberName(parameter.name)};`);
        }

        const methods: (Located & ClassMethod<unknown>)[] = [...node.methods];
        if (node.constructor)
            methods.push(node.constructor as Located & ClassMethod<unknown>);
        for (const method of methods)
        {
            if (!method.body)
                continue;
            const parameterProperties = method.name === 'constructor'
                ? method.parameters
                    .flatMap(parameter => parameter.propertyModifiers && typeof parameter.name === 'string'
                        ? [`this.${classMemberName(parameter.name)} = ${parameter.name};`]
                        : [])
                : [];
            const start = method.loc?.start.offset;
            const end = method.loc?.end.offset;
            if (start !== undefined && end !== undefined)
                classMembers.push({
                    offset: method.loc?.start.offset ?? Number.MAX_SAFE_INTEGER,
                    start,
                    end,
                    text: `${'    '.repeat(depth + 1)}${method.static ? 'static ' : ''}${method.isAsync ? 'async ' : ''}${classMemberName(method.name)}(${parameters(method.parameters, root, context)}) ${method.body ? block(method.body, root, context, parameterProperties, depth + 1) : '{}'}`,
                });
        }
        for (const accessor of node.accessors)
        {
            if (accessor.isAbstract || !accessor.body)
                continue;
            const accessorParameters = accessor.parameters?.map(parameter =>
                typeof parameter.name === 'string' ? parameter.name : root.expression(parameter.name, context)).join(', ') ?? '';
            const start = accessor.loc?.start.offset;
            const end = accessor.loc?.end.offset;
            if (start !== undefined && end !== undefined)
                classMembers.push({
                    offset: accessor.loc?.start.offset ?? Number.MAX_SAFE_INTEGER,
                    start,
                    end,
                    text: `${'    '.repeat(depth + 1)}${accessor.static ? 'static ' : ''}${accessor.kind} ${classMemberName(accessor.name)}(${accessorParameters}) ${accessor.body ? block(accessor.body, root, context, [], depth + 1) : '{}'}`,
                });
        }
        let previousEnd = node.loc?.start.offset ?? 0;
        for (const member of classMembers.sort((left, right) => left.offset - right.offset))
        {
            members.push(...commentsBetween(sourceText, commentTokens, previousEnd, member.start)
                .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}`)));
            members.push(member.text);
            previousEnd = member.end;
        }
        if (node.loc?.end.offset !== undefined)
            members.push(...commentsBetween(sourceText, commentTokens, previousEnd, node.loc.end.offset)
                .flatMap(comment => comment.split('\n').map(line => `${'    '.repeat(depth + 1)}${line}`)));
        return context.pass(`${pad}class ${node.name}${base} {\n${members.join('\n')}${members.length ? '\n' : ''}${pad}}`);
    }
}
