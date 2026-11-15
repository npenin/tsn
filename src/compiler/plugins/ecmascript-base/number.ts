// `Math` as `string.ts` sees it when it runs as TypeScript (it is also compiled by this compiler). The `Math` this compiler compiles is `number.tsn`:
// the import resolver tries `.tsn` before `.ts`, so `./number.js` is the language source there, not this file.
export class Math
{
    static min(a: number, b: number, ...rest: number[]): number
    {
        return rest.reduce((lowest, value) => value < lowest ? value : lowest, a < b ? a : b);
    }

    static max(a: number, b: number, ...rest: number[]): number
    {
        return rest.reduce((highest, value) => value > highest ? value : highest, a > b ? a : b);
    }
}
