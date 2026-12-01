// The runtime's `Uint8Array` (uint8array.tsn) has two methods the JavaScript one lacks, which `string.ts` uses to grow a string in place.
// Tests that run `string.ts` under Node get them here: the bytes are the ArrayBuffer, `view` is another array over it.
const prototype = Uint8Array.prototype as unknown as { address?: () => unknown; view?: (length: number) => Uint8Array };
prototype.address ??= function (this: Uint8Array) { return this.buffer; };
prototype.view ??= function (this: Uint8Array, length: number) { return new Uint8Array(this.buffer, this.byteOffset, length); };
