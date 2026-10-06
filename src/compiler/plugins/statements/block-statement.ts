/**
 * Block Statement Plugin
 * Parses: { statements... }
 */

import { BlockStatementPlugin } from '../../../parser/helpers/block-plugin.js';
import { Token } from '../../../parser/helpers/token.js';
import type { BlockStatement } from '../../../parser/statements/index.js';
import type { Located } from '../../../shared/extensions.js';
import type { ParserWalkerPlugin } from '../../../shared/parser-plugin.js';

export class BraceBlockStatementPlugin<TType> extends BlockStatementPlugin<TType> implements ParserWalkerPlugin<Located & BlockStatement, TType>
{
    constructor()
    {
        super(new Token('{'), new Token('}'));
    }
}
