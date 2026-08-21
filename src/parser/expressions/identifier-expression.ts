import { Expression } from './expression.js';
import { ExpressionType } from './expression-type.js';


/**
 * Represents an identifier (variable reference) in an expression.
 */
export class IdentifierExpression extends Expression
{
    /**
     * Gets the type of the expression.
     */
    public get type(): ExpressionType.ParameterExpression { return ExpressionType.ParameterExpression; }

    /**
     * Creates a new IdentifierExpression instance.
     * @param name - The identifier name (variable name)
     * @param llvmType - The LLVM type of the identifier
     */
    constructor(
        public readonly name: string,
    )
    {
        super();
    }

    public toString(): string
    {
        return this.name;
    }
}
