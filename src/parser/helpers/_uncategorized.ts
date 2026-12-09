export function escapeRegex(str: string): string
{
    return str.replace(/[-[\]{}()*+?.\\^$|]/g, "\\$&");
}

const simpleEscapes: Record<string, string> = {
    n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0',
};

/**
 * Decodes ECMAScript string-literal escape sequences (`\n`, `\t`, `\xHH`,
 * `\uHHHH`, `\u{H…}`, line continuations, …). An unknown escape stands for the
 * escaped character itself (`\q` → `q`), as in JavaScript.
 */
export function decodeStringEscapes(raw: string, escapeChar: string = '\\'): string
{
    if (!raw.includes(escapeChar))
        return raw;

    let result = '';
    for (let i = 0; i < raw.length; i++)
    {
        const char = raw[i]!;
        if (char !== escapeChar || i === raw.length - 1)
        {
            result += char;
            continue;
        }

        const next = raw[++i]!;
        if (next in simpleEscapes)
            result += simpleEscapes[next];
        else if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(raw.substring(i + 1, i + 3)))
        {
            result += String.fromCharCode(parseInt(raw.substring(i + 1, i + 3), 16));
            i += 2;
        }
        else if (next === 'u' && raw[i + 1] === '{')
        {
            const end = raw.indexOf('}', i + 2);
            const hex = end > 0 ? raw.substring(i + 2, end) : '';
            if (/^[0-9a-fA-F]{1,6}$/.test(hex))
            {
                result += String.fromCodePoint(parseInt(hex, 16));
                i = end;
            }
            else
                result += next;
        }
        else if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(raw.substring(i + 1, i + 5)))
        {
            result += String.fromCharCode(parseInt(raw.substring(i + 1, i + 5), 16));
            i += 4;
        }
        else if (next === '\r')
        {
            // line continuation: drop the escaped line break (\r or \r\n)
            if (raw[i + 1] === '\n')
                i++;
        }
        else if (next !== '\n' && next !== ' ' && next !== ' ')
            result += next;
    }
    return result;
}
