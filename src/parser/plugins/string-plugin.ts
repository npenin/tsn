/**
 * String literal plugin for parsing string expressions.
 * Integrates ECMAScript string support seamlessly.
 */

import { ConstantExpression } from '../expressions/constant-expression.js';
import { Token } from '../helpers/token.js';
import { BlockExpressionPlugin } from '../helpers/block-plugin.js';
import type { ParserPlugin } from '../../shared/parser-plugin.js';
import type { Located } from '../../shared/extensions.js';

const singleQuote = new Token("'");
const doubleQuote = new Token('"');
const backtick = new Token('`');

export class SingleQuotedStringPlugin extends BlockExpressionPlugin<Located & ConstantExpression<string>> implements ParserPlugin
{
    constructor()
    {
        super(singleQuote, singleQuote, { contextMode: 'expressions', readMode: 'string' }, '\\');
    }
}

export class DoubleQuotedStringPlugin extends BlockExpressionPlugin<Located & ConstantExpression<string>> implements ParserPlugin
{
    constructor()
    {
        super(doubleQuote, doubleQuote, { contextMode: 'expressions', readMode: 'string' }, '\\');
    }
}

export class BacktickStringPlugin extends BlockExpressionPlugin<Located & ConstantExpression<string>> implements ParserPlugin
{
    constructor()
    {
        super(backtick, backtick, { contextMode: 'expressions', readMode: 'string' }, '\\');
    }
}
