export function escapeRegex(str: string): string
{
    return str.replace(/[-[\]{}()*+?.\\^$|]/g, "\\$&");
}

export function extractPattern(exp: RegExp): string
{
    const sexp = exp.toString();
    return sexp.substring(1, sexp.length - exp.flags.length - 1);
}
