/**
 * Enum representing binary operators.
 */
export enum BinaryOperator
{
    Equal = '==',
    StrictEqual = '===',
    NotEqual = '!=',
    StrictNotEqual = '!==',
    LessThan = '<',
    LessThanOrEqual = '<=',
    GreaterThan = '>',
    GreaterThanOrEqual = '>=',
    And = '&&',
    Or = '||',
    Minus = '-',
    Plus = '+',
    Modulo = '%',
    Div = '/',
    Times = '*',
    Pow = '^',
    Dot = '.',
    QuestionDot = '?.',
    Format = '#',
    Unknown = 'x'
}

// (TS numeric enums have reverse mappings; string enums like this one never did, so nothing is added at run time)
