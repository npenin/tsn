// Token kinds and modifiers of the language service. Kept apart from `language-service.ts` (which needs Node) so the parser and the type system can name them.

export enum TokenType
{
  namespace,
  class,
  enum,
  interface,
  struct,
  typeParameter,
  type,
  parameter,
  variable,
  property,
  enumMember,
  decorator,
  event,
  function,
  method,
  macro,
  label,
  comment,
  string,
  keyword,
  number,
  regexp,
  operator,
  constant,
};

export type Modifier =
  'declaration' |
  'definition' |
  'readonly' |
  'static' |
  'deprecated' |
  'abstract' |
  'async' |
  'modification' |
  'documentation' |
  'defaultLibrary';
