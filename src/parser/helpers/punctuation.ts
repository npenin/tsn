import { Token } from './token.js';

// Punctuation tokens shared by the expression / type parser plugins (a leaf module: it breaks import cycles).
export const newArrayStartToken: Token = new Token('[');
export const newArrayEndToken: Token = new Token(']');
export const newObjectStartToken: Token = new Token('{');
export const newObjectEndToken: Token = new Token('}');
export const colonToken: Token = new Token(':');
export const commaToken: Token = new Token(',');
export const desctructuringToken: Token = new Token('...');
export const functionArgStartToken: Token = new Token('(');
export const functionArgEndToken: Token = new Token(')');
export const optionalToken: Token = new Token('?');
export const semiColonToken: Token = new Token(';');
