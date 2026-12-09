import { Int32EmitPlugin } from './int32-emit.js';
import { IdentifierEmitPlugin } from './identifier-emit.js';
import { CallEmitPlugin } from './call-emit.js';
import { MemberEmitPlugin } from './member-emit.js';
import { StringLiteralEmitPlugin } from './string-emit.js';
// import { AsOperatorEmitPlugin } from './as-operator-emit.js';
import { InstantiateEmitPlugin } from './instantiate-emit.js';
import { ArrayEmitPlugin } from './array-emit.js';
import type { ILLVMEmitPlugin } from '../../emit-plugin.js';


export function createParserEmitPlugins(): ILLVMEmitPlugin<any>[]
{
    return [
        new Int32EmitPlugin(),
        new IdentifierEmitPlugin(),
        new CallEmitPlugin(),
        new InstantiateEmitPlugin(),
        new ArrayEmitPlugin(),
        new MemberEmitPlugin(),
        new StringLiteralEmitPlugin(),
        // new AsOperatorEmitPlugin(),
    ];
}
