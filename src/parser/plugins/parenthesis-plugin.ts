import { Token } from "../helpers/token.js";
import { BlockExpressionPlugin } from "../helpers/block-plugin.js";
import type { ParserPlugin } from "../../shared/parser-plugin.js";

/**
 * Parenthesis expression plugin
 * Parses: ( expression )
 */
export class ParenthesisPlugin extends BlockExpressionPlugin implements ParserPlugin
{
    constructor()
    {
        super(new Token('('), new Token(')'), { contextMode: 'expressions', readMode: 'expressions' });
    }

}

/**
 * Parenthesis expression plugin
 * Parses: ( expression )
 */
export class TypeParenthesisPlugin extends BlockExpressionPlugin implements ParserPlugin
{
    constructor()
    {
        super(new Token('('), new Token(')'), { contextMode: 'type', readMode: 'expressions' });
    }

}
