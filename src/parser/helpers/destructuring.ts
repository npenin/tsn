import type { Located } from '../../shared/extensions.js';
import type { VariableDeclaration } from '../statements/index.js';
import { NewExpression } from '../expressions/new-expression.js';
import { MemberExpression } from '../expressions/member-expression.js';
import { ParameterExpression } from '../expressions/parameter-expression.js';
import { ConstantExpression } from '../expressions/constant-expression.js';
import { CallExpression } from '../expressions/call-expression.js';

let counter = 0;

/**
 * `const { a, b: c } = expr;` and `const [x, y, ...rest] = expr;` become plain declarations:
 *
 *     const $d0 = expr; const a = $d0.a; const c = $d0.b; ...      const x = $d0[0]; const rest = $d0.slice(2);
 *
 * Nested patterns recurse. Declarations that are not patterns come back unchanged.
 */
export function expandDestructuring<T>(declaration: Located & VariableDeclaration<T>): (Located & VariableDeclaration<T>)[]
{
    if (typeof declaration.name === 'string' || !declaration.initializer)
        return [declaration];
    const pattern = declaration.name as unknown as NewExpression<T>;
    const loc = declaration.loc;
    const temporary = `$d${counter++}`;
    const result: (Located & VariableDeclaration<T>)[] = [{ ...declaration, name: temporary, mutable: false, isConst: false }];

    // `declare` and `expandPattern` call each other: the dialect has no forward reference to a later local, so go through a holder
    let expandRef: ((node: NewExpression<T>, object: string) => void) | undefined = undefined;
    const declare = (binding: unknown, value: unknown): void =>
    {
        const target = binding as { type?: string; name?: unknown; newType?: string; left?: { name?: unknown } };
        if (target.type === 'param' && typeof target.name === 'string')
            result.push({ statementKind: 'variable-declaration', name: target.name, mutable: declaration.mutable, isConst: declaration.isConst, optional: false, exported: declaration.exported, declaredType: undefined, initializer: value, loc } as unknown as Located & VariableDeclaration<T>);
        else if (target.type === 'new' && (target.newType === '{' || target.newType === '['))
        {
            // nested pattern: bind the value to a temporary first
            const inner = `$d${counter++}`;
            result.push({ statementKind: 'variable-declaration', name: inner, mutable: false, isConst: false, optional: false, exported: false, declaredType: undefined, initializer: value, loc } as unknown as Located & VariableDeclaration<T>);
            expandRef!(target as unknown as NewExpression<T>, inner);
        }
    };

    const memberOf = (object: string, key: string | number): MemberExpression<any, any, any> =>
        Object.assign(new MemberExpression(Object.assign(new ParameterExpression(object), { loc }) as never, Object.assign(new ConstantExpression(key), { loc }) as never, false), { loc }) as never;

    const expandPattern = (node: NewExpression<T>, object: string): void =>
    {
        node.init.forEach((entry, index) =>
        {
            const source = entry.source as unknown as { type?: string; name?: unknown; source?: unknown; argument?: unknown; expression?: unknown };
            if (node.newType === '{')
            {
                const member = entry.member as unknown as { name?: unknown; value?: unknown };
                const key = typeof member.name === 'string' ? member.name : String(member.value);
                declare(entry.source, memberOf(object, key));
            }
            else
            {
                // `...rest` (a spread of a name) takes the remaining elements
                if (source.type === 'spread')
                {
                    const rest = (source.source ?? source.argument ?? source.expression) as unknown;
                    const slice = Object.assign(new CallExpression(memberOf(object, 'slice').source as never, Object.assign(new ConstantExpression('slice'), { loc }) as never, [Object.assign(new ConstantExpression(index), { loc })] as never, false), { loc });
                    declare(rest, slice);
                }
                else
                    declare(entry.source, memberOf(object, index));
            }
        });
    };
    expandRef = expandPattern;
    expandPattern(pattern, temporary);
    return result;
}
