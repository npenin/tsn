/** The few things about the AST that the ownership passes share. */
export type Node = Record<string, any>;
export type Report = (message: string, loc: any) => void;

/** not part of the code: positions, types, operator declarations and the contexts inference hangs on nodes */
const skippedKeys = new Set(['loc', 'declaredType', 'returnType', 'overloads', 'generic', 'types', 'implements', 'inferenceContext']);

/** the AST nodes directly under `node` */
export function childrenOf(node: Node): Node[]
{
    const children: Node[] = [];
    const add = (value: unknown) =>
    {
        if (Array.isArray(value))
            value.forEach(add);
        else if (value && typeof value === 'object')
            children.push(value as Node);
    };
    // `constructor` is also a property of every object: `Object.keys` only gives the one a node owns
    for (const key of Object.keys(node))
        if (!skippedKeys.has(key))
            add(node[key]);
    return children;
}

export const isIdentifier = (node: Node | undefined) => node?.['type'] === 'param';
export const memberName = (member: Node | undefined): string => member?.['value'] ?? member?.['name'];
export const typeName = (type: Node | undefined): string | undefined => type?.['name'] ?? type?.['native']?.to?.name?.replace(/^class\./, '');
