import type { Statement } from '../../parser/statements/index.js';
import type { ImportDeclaration, ImportSpecifier } from '../plugins/statements/import-declaration.js';

export function moduleSpecifier(declaration: ImportDeclaration, sourceText?: string): string
{
    const start = declaration.loc?.start.offset;
    const end = declaration.loc?.end.offset;
    if (sourceText && start !== undefined)
    {
        const source = sourceText.slice(start, end ?? sourceText.length);
        const match = /\bfrom\s+(['"])(?:\\.|[^\\])*?\1/.exec(source);
        const quote = match?.[1];
        if (match && quote)
            return match[0].slice(match[0].indexOf(quote));
    }
    return JSON.stringify(declaration.from);
}

export function writeImport(statement: ImportDeclaration, includeTypes = false, sourceText?: string): string
{
    const imported: ImportSpecifier[] = includeTypes ? statement.imports : statement.imports.filter(item => !item.typeOnly);
    if (imported.length === 0)
        return '';
    if (imported.some(item => item.name === '*'))
    {
        const namespace = imported.find(item => item.name === '*')!;
        return `import ${includeTypes && namespace.typeOnly ? 'type ' : ''}* as ${namespace.alias ?? 'module'} from ${moduleSpecifier(statement, sourceText)};`;
    }
    const defaults = imported.filter(item => item.default);
    const named = imported.filter(item => !item.default);
    const allTypeOnly = includeTypes && imported.every(item => item.typeOnly);
    const specifiers = [
        ...defaults.map(item => item.alias ?? item.name),
        ...(named.length ? [`{ ${named.map(item => `${includeTypes && item.typeOnly && !allTypeOnly ? 'type ' : ''}${item.alias ? `${item.name} as ${item.alias}` : item.name}`).join(', ')} }`] : []),
    ];
    return `import ${allTypeOnly ? 'type ' : ''}${specifiers.join(', ')} from ${moduleSpecifier(statement, sourceText)};`;
}

export function writeDeclarationImport(statement: ImportDeclaration, sourceText: string | undefined, declarationText: string): string
{
    const identifiers = new Set(declarationText.match(/[A-Za-z_$][\w$]*/g) ?? []);
    const imports = statement.imports.filter(item => identifiers.has(item.alias ?? item.name));
    return writeImport({ ...statement, imports }, true, sourceText);
}

export function writeExport(statement: { exports?: { name: string; alias?: string; typeOnly?: boolean }[]; declaration?: Statement }, declaration: ImportDeclaration | undefined, includeTypes: boolean, sourceText?: string): string
{
    const allSpecifiers = statement.exports?.length ? statement.exports : declaration?.imports ?? [];
    const allTypeOnly = includeTypes && allSpecifiers.length > 0 && allSpecifiers.every(item => item.typeOnly);
    const formatSpecifier = (item: { name: string; alias?: string | undefined; typeOnly?: boolean | undefined }) =>
        `${includeTypes && item.typeOnly && !allTypeOnly ? 'type ' : ''}${item.alias ? `${item.name} as ${item.alias}` : item.name}`;
    const specifiers = (statement.exports ?? [])
        .filter(item => includeTypes || !item.typeOnly)
        .map(formatSpecifier);
    if (declaration)
    {
        const from = moduleSpecifier(declaration, sourceText);
        if (declaration.imports.some(item => item.name === '*'))
        {
            const namespace = declaration.imports.find(item => item.name === '*')!;
            if (namespace.typeOnly && !includeTypes)
                return '';
            const typePrefix = namespace.typeOnly ? 'type ' : '';
            return namespace.alias
                ? `export ${typePrefix}* as ${namespace.alias} from ${from};`
                : `export ${typePrefix}* from ${from};`;
        }
        const imports = declaration.imports.filter(item => includeTypes || !item.typeOnly);
        const named = specifiers.length ? specifiers : imports.map(formatSpecifier);
        if (!named.length)
            return declaration.imports.length === 0 && !statement.exports?.length
                ? `export {} from ${from};`
                : '';
        return `export ${allTypeOnly ? 'type ' : ''}{ ${named.join(', ')} } from ${from};`;
    }
    if (!specifiers.length)
        return '';
    return `export ${allTypeOnly ? 'type ' : ''}{ ${specifiers.join(', ')} };`;
}
