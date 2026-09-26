import type { ExpressionLite } from "./expression.js";

export interface AwaitedExpression extends ExpressionLite
{
    type: 'await';
    expression: ExpressionLite;
}