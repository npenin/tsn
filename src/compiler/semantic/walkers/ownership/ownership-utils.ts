import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import type { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';
import type { ISemanticContext } from '../../../../shared/ISemanticContext.js';
import { OwnershipState, type Scope } from '../../../../parser/types.js';
import type { Located } from '../../../../shared/extensions.js';

export function addOwnershipError<TType>(context: ISemanticContext<TType>, message: string, loc: Located & (any)['loc'], code?: string): void
{
    context.diagnostics.push({
        level: 'error',
        message,
        code,
        phase: context.currentPhase,
        span: loc
    });
    context.success = false;
}

export function checkMove<TType>(expression: ExpressionLite, context: ISemanticContext<TType>): void
{
    if (expression.type === ExpressionType.ParameterExpression)
    {
        const varName = (expression as ParameterExpression<any>).name;
        const varInfo = context.lookupVariable(varName);

        if (varInfo)
        {
            if (varInfo.ownership === OwnershipState.Moved)
            {
                addOwnershipError(context, `Use of moved value: ${varName}`, 'E0382');
            }
            else if (varInfo.ownership === OwnershipState.Borrowed)
            {
                addOwnershipError(context, 'Cannot move out of ' + varName + ' because it is borrowed', 'E0505');
            }
            else
            {
                varInfo.ownership = OwnershipState.Moved;
            }
        }
    }
}

export function checkBorrow<TType>(expression: Partial<Located> & (ExpressionLite), context: ISemanticContext<TType>): void
{
    if (expression.type === ExpressionType.ParameterExpression)
    {
        const varName = (expression as (ParameterExpression<any>)).name;
        const varInfo = context.lookupVariable(varName);

        if (varInfo?.ownership === OwnershipState.Moved)
        {
            addOwnershipError(context, `Borrow of moved value: ${varName}`, expression.loc, 'E0382');
        }
    }
}

export function checkDrops<TType>(scope: Scope<TType>): void
{
    for (const [, info] of scope.variables)
    {
        if (info.ownership === OwnershipState.Owned)
        {
            info.ownership = OwnershipState.Dropped;
        }
    }
}
