/**
 * Enum representing different types of expressions.
 */
export enum ExpressionType
{
    BinaryExpression = 'binary',
    TernaryExpression = "ternary",
    IfStatement = 'if',
    ElseStatement = 'else',
    UnaryExpression = 'unary',
    ParameterExpression = 'param',
    ConstantExpression = 'const',
    LambdaExpression = 'lambda',
    MemberExpression = 'member',
    CallExpression = 'call',
    ApplySymbolExpression = 'applySymbol',
    NewExpression = 'new',
    Instantiate = 'instantiate',
    Format = 'format',
    AssignmentExpression = 'assign',
    Unknown = 'unknown',
}
