/** the UTF-8 bytes of a string (no `TextEncoder` in the dialect) */
export function utf8Bytes(text: string): number[]
{
    const bytes: number[] = [];
    for (let i = 0; i < text.length; i++)
    {
        let code = text.charCodeAt(i);
        // a surrogate pair is one code point
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length)
        {
            const next = text.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff)
            {
                code = 0x10000 + ((code - 0xd800) * 0x400) + (next - 0xdc00);
                i++;
            }
        }
        if (code < 0x80)
            bytes.push(code);
        else if (code < 0x800)
        {
            bytes.push(0xc0 + Math.floor(code / 64));
            bytes.push(0x80 + (code % 64));
        }
        else if (code < 0x10000)
        {
            bytes.push(0xe0 + Math.floor(code / 4096));
            bytes.push(0x80 + (Math.floor(code / 64) % 64));
            bytes.push(0x80 + (code % 64));
        }
        else
        {
            bytes.push(0xf0 + Math.floor(code / 262144));
            bytes.push(0x80 + (Math.floor(code / 4096) % 64));
            bytes.push(0x80 + (Math.floor(code / 64) % 64));
            bytes.push(0x80 + (code % 64));
        }
    }
    return bytes;
}
