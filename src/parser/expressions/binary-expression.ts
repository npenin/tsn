import { BinaryOperator } from './binary-operator.js';
import { Expression, type ExpressionLite, type Expressions, type StrictExpressions } from './expression.js';
import { ExpressionType } from './expression-type.js';

/**
 * Represents a binary expression.
 * @template T - The type of the expressions.
 */
export class BinaryExpression<T extends ExpressionLite = StrictExpressions> extends Expression
{
    /**
     * Gets the type of the expression.
     * @returns {ExpressionType.BinaryExpression} The type of the expression.
     */
    public get type(): ExpressionType.BinaryExpression { return ExpressionType.BinaryExpression; }

    /**
     * Initializes a new instance of the BinaryExpression class.
     * @param {T} left - The left expression.
     * @param {BinaryOperator} operator - The binary operator.
     * @param {T} right - The right expression.
     */
    constructor(public left: T, public operator: string, public right: T)
    {
        // if (left.llvmType !== right.llvmType && left.llvmType && right.llvmType)
        // {
        //     throw new Error(`Mismatched types in binary expression (left: ${left.llvmType}, operator: ${operator}, right: ${right.llvmType})`);
        // }
        // Type checking is deferred to semantic analysis phase, not parsing
        // Operators are dynamically defined and may have different type rules
        super();
    }

    // /**
    //  * Applies precedence to a parsed binary expression.
    //  * @param {ParsedBinary} operation - The parsed binary expression.
    //  * @returns {ParsedBinary} The parsed binary expression with applied precedence.
    //  */
    // public static applyPrecedence<T extends Expressions = StrictExpressions>(operation: BinaryExpression<T>): BinaryExpression<T> | MemberExpression<any, any, T> | TernaryExpression
    // {
    //     if (operation.operator != BinaryOperator.Plus && operation.operator != BinaryOperator.Minus)
    //     {
    //         if (operation.right instanceof BinaryExpression)
    //         {
    //             const right = BinaryExpression.applyPrecedence(operation.right);
    //             switch (operation.operator)
    //             {
    //                 case BinaryOperator.Times: // b*c+d ==> (b*c)+d
    //                 case BinaryOperator.Div:
    //                 case BinaryOperator.And:
    //                     return new BinaryExpression(new BinaryExpression(operation.left, operation.operator, right.left), right.operator, right.right);
    //                 case BinaryOperator.QuestionDot:
    //                 case BinaryOperator.Dot:
    //                     return new MemberExpression(new MemberExpression(operation.left as TypedExpression<unknown>, right.left, operation.operator == BinaryOperator.QuestionDot), right.right, right.operator == BinaryOperator.QuestionDot);
    //             }
    //         }
    //         if (operation.right instanceof TernaryExpression)
    //         {
    //             return new TernaryExpression(new BinaryExpression(operation.left, operation.operator, operation.right.first), operation.right.operator, operation.right.second, operation.right.third)
    //         }
    //     }
    //     return operation;
    // }

    public toString(): string
    {
        return `( ${this.left} ${this.operator} ${this.right} )`
    }
}
