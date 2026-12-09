import { parameters } from './syntax.js';
import type { ParameterDeclaration } from '../../parser/statements/index.js';

export function printedTypeName(type: unknown): string
{
    if (!type || typeof type !== 'object' || !('kind' in type))
        return 'unknown';
    const value = type as { kind: string; name?: string; value?: unknown; members?: unknown[]; typeArgs?: unknown[]; base?: unknown; elements?: { type: unknown; optional?: boolean; rest?: boolean }[]; parameters?: { name: string; type: unknown; optional?: boolean; rest?: boolean }[]; returnType?: unknown; properties?: Map<unknown, { type: unknown; optional?: boolean; readonly?: boolean }>; constraint?: unknown; checkType?: unknown; extendsType?: unknown; trueType?: unknown; falseType?: unknown };
    switch (value.kind)
    {
        case 'primitive':
        case 'typeParam':
        case 'infer':
            return value.name ? declarationTypeName(value.name) : 'unknown';
        case 'literal':
            return typeof value.value === 'string' ? `'${value.value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'` : String(value.value);
        case 'typeRef':
            {
                const name = value.name ? declarationTypeName(value.name) : value.base ? printedTypeName(value.base) : 'unknown';
                if (name.endsWith('[]') && value.typeArgs?.length === 1)
                    return `${printedTypeName(value.typeArgs[0])}[]`;
                return `${name}${value.typeArgs?.length ? `<${value.typeArgs.map(printedTypeName).join(', ')}>` : ''}`;
            }
        case 'union':
        case 'intersection':
            return value.members?.map(printedTypeName).join(value.kind === 'union' ? ' | ' : ' & ') ?? 'unknown';
        case 'tuple':
            return `[${value.elements?.map(element => `${element.rest ? '...' : ''}${printedTypeName(element.type)}${element.optional ? '?' : ''}`).join(', ') ?? ''}]`;
        case 'function':
            return `(${value.parameters?.map(parameter => `${parameter.rest ? '...' : ''}${parameter.name}${parameter.optional ? '?' : ''}: ${printedTypeName(parameter.type)}`).join(', ') ?? ''}) => ${printedTypeName(value.returnType)}`;
        case 'generic':
            return value.name ? declarationTypeName(value.name) : value.base ? printedTypeName(value.base) : 'unknown';
        case 'native':
            return value.name ?? 'number';
        case 'object':
            {
                const properties = value.properties ? Array.from(value.properties, ([key, property]) =>
                    `${property.readonly ? 'readonly ' : ''}${String(key)}${property.optional ? '?' : ''}: ${printedTypeName(property.type)};`) : [];
                return `{ ${properties.join(' ')} }`;
            }
        case 'class':
        case 'enum':
            return value.name === 'String' ? 'string' : value.name ? declarationTypeName(value.name) : 'unknown';
        case 'conditional':
            return `${printedTypeName(value.checkType)} extends ${printedTypeName(value.extendsType)} ? ${printedTypeName(value.trueType)} : ${printedTypeName(value.falseType)}`;
        default:
            return 'unknown';
    }
}

export function declarationTypeName(name: string): string
{
    return name.replace(/\$box$/, '');
}

export function typeParameters(items: { name: string; constraint?: unknown; default?: unknown }[] | undefined): string
{
    if (!items?.length)
        return '';
    return `<${items.map(item => `${typeof item.name === 'string' ? declarationTypeName(item.name) : 'T'}${item.constraint ? ` extends ${printedTypeName(item.constraint)}` : ''}${item.default ? ` = ${printedTypeName(item.default)}` : ''}`).join(', ')}>`;
}

export function declarationParameters(parameters: readonly ParameterDeclaration<unknown>[]): string
{
    return parameters.map(parameter =>
    {
        const name: string = typeof parameter.name === 'string' ? parameter.name as string : 'arg';
        const optional = parameter.optional || parameter.initializer !== undefined;
        return `${parameter.rest ? '...' : ''}${name}${optional ? '?' : ''}: ${printedTypeName(parameter.declaredType)}`;
    }).join(', ');
}
