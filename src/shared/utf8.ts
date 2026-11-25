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

/** the body of an LLVM `c"..."` string constant: printable ASCII as is, every other byte (and `"` and `\`) as `\XX` */
export function llvmStringBody(text: string): string
{
    const hexDigits = '0123456789ABCDEF';
    const bytes = utf8Bytes(text);
    let body = '';
    for (let i = 0; i < bytes.length; i++)
    {
        const byte = bytes[i]!;
        if (byte >= 0x20 && byte <= 0x7e && byte !== 0x22 && byte !== 0x5c)
            body += String.fromCharCode(byte);
        else
            body += '\\' + hexDigits.charAt(Math.floor(byte / 16)) + hexDigits.charAt(byte % 16);
    }
    return body;
}

