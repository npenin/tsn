import { Token } from './token.js';

// Punctuation tokens shared by the expression / type parser plugins (a leaf module: it breaks import cycles).
export const newArrayStartToken = new Token('[');
export const newArrayEndToken = new Token(']');
export const newObjectStartToken = new Token('{');
export const newObjectEndToken = new Token('}');
export const colonToken = new Token(':');
export const commaToken = new Token(',');
export const desctructuringToken = new Token('...');
export const functionArgStartToken = new Token('(');
export const functionArgEndToken = new Token(')');
export const optionalToken = new Token('?');
export const semiColonToken = new Token(';');
