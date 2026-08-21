/**
 * Example custom operator extension.
 * 
 * This demonstrates how to create a custom operator plugin
 * that integrates with the compiler's plugin system.
 * 
 * Usage:
 *   compiler input.src -e ./extensions/power-operator.js
 */

import type { IRBlock } from '../dist/llvm-adapter/ir.js';
import type { Expression } from '../dist/parser/expressions/expression.js';
import { BinaryExpression } from '../dist/parser/expressions/binary-expression.js';
import { InfixPlugin } from '../dist/parser/plugins/infix-plugin.js';
import { nextSSA } from '../dist/llvm-adapter/ssa.js';
import type { CodeGenContext } from '../dist/compiler/extensions.js';

/**
 * Power operator plugin: a ** b
 * Implements exponentiation using llvm.pow intrinsic.
 * Right-associative: 2 ** 3 ** 2 = 2 ** 9 = 512
 */
export class PowerOperatorPlugin extends InfixPlugin
{
    readonly metadata = {
        name: 'power-operator',
        version: '1.0.0',
        description: 'Exponentiation operator (**)',
        author: 'Example'
    };

    constructor()
    {
        super('**', 30, 'right');
    }

    emit(expression: Expression, context: CodeGenContext<IRBlock>): string | undefined
    {
        const binExp = expression as BinaryExpression;
        const left = context.parser.emit(binExp.left, context);
        const right = context.parser.emit(binExp.right, context);

        if (left === undefined || right === undefined) return undefined;

        const type = binExp.left.llvmType;

        // For integer types, we need to convert to float, call pow, and convert back
        if (type === 'i32' || type === 'i64')
        {
            const floatLeft = nextSSA();
            const floatRight = nextSSA();
            const powResult = nextSSA();
            const intResult = nextSSA();

            context.currentBlock!.emit(`${floatLeft} = sitofp ${type} ${left} to double`);
            context.currentBlock!.emit(`${floatRight} = sitofp ${type} ${right} to double`);
            context.currentBlock!.emit(`${powResult} = call double @llvm.pow.f64(double ${floatLeft}, double ${floatRight})`);
            context.currentBlock!.emit(`${intResult} = fptosi double ${powResult} to ${type}`);

            return intResult;
        } else
        {
            // For float types, call pow directly
            const ssa = nextSSA();
            const intrinsic = `llvm.pow.${type}`;
            context.currentBlock!.emit(`${ssa} = call ${type} @${intrinsic}(${type} ${left}, ${type} ${right})`);
            return ssa;
        }
    }
}

// Export for dynamic loading
export const extension = new PowerOperatorPlugin();
export default PowerOperatorPlugin;
