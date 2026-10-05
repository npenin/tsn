/**
 * Base Extension
 * 
 * Provides minimal core language features:
 * - Number literals (Int32)
 * - Double-quoted string literals
 * - Identifiers
 * - Parenthesis (grouping)
 */

import { Int32Plugin } from '../parser/plugins/number-plugin.js';
import { DoubleQuotedStringPlugin } from '../parser/plugins/string-plugin.js';
import { IdentifierPlugin } from '../parser/plugins/identifier-plugin.js';
import { ParenthesisPlugin } from '../parser/plugins/parenthesis-plugin.js';
import type { Extension } from '../shared/extension-loader.js';
import { BinaryOperatorWalkerPlugin, ExpressionStatementWalkerPlugin, IdentifierWalkerPlugin, ProgramWalkerPlugin, StringLiteralWalkerPlugin, UnaryOperatorWalkerPlugin } from '../compiler/semantic/plugins/index.js';
import type { Program } from '../parser/statements/index.js';
import type { Located } from '../shared/extensions.js';
import type { NoPhaseSupport } from '../pipeline/index.js';
import { InfixPlugin, PrefixPlugin, SuffixPlugin } from '../parser/plugins/index.js';
import { operatorPlugin } from '../shared/operator-registry.js';
import { ExpressionType } from '../parser/expressions/expression-type.js';
import type { AssignmentExpression } from '../parser/expressions/assignment-expression.js';
import type { ExpressionLite } from '../parser/expressions/index.js';
import { ConstantWalkerPlugin } from '../compiler/semantic/plugins/expressions/constant-walker-plugin.js';
import { StatementDeclarationPlugin } from '../compiler/plugins/statements/statement-declaration.js';

/**
 * Base extension - minimal core language features.
 */
export const BaseExtension: Extension<any> = {
    metadata: {
        name: 'base',
        version: '1.0.0',
        description: 'Core language features: numbers, strings, identifiers, parenthesis',
    },
    /**
     * Return all base extension plugins.
     */
    plugins: [
        new Int32Plugin(),
        new DoubleQuotedStringPlugin(),
        new IdentifierPlugin(),
        new ParenthesisPlugin(),

        new ProgramWalkerPlugin(),
        new StatementDeclarationPlugin(),
        new ExpressionStatementWalkerPlugin(),
        new StringLiteralWalkerPlugin(),
        new IdentifierWalkerPlugin(),
        new BinaryOperatorWalkerPlugin(),
        new UnaryOperatorWalkerPlugin(),
        new ConstantWalkerPlugin(),
        new SuffixPlugin(),
        new InfixPlugin(),
        new PrefixPlugin(),
        operatorPlugin({
            operator: '=',
            commutative: false,
            type: 'infix',
            // follow: /\s/,
            associative: false,
            distributive: false,
            associativity: 'right',
            kind: 'function',
            parameters: [{ name: 'left', type: { kind: 'typeRef', name: 'TVar' } }, { name: 'right', type: { kind: 'typeRef', name: 'TInit' } }],
            parsingModes: ['expressions'],
            precedence: 2,
            returnType: { kind: 'typeRef', name: 'TInit' },
            typeParams: [{ kind: 'typeParam', name: 'TVar' }, { kind: 'typeParam', name: 'TInit' }],
            replace(context, left, right): AssignmentExpression<ExpressionLite>
            {
                return {
                    left,
                    right,
                    type: ExpressionType.AssignmentExpression
                }
            }
        }),
    ]
};
