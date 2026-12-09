import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { TypeInferenceAnalyzer, TypeInferenceContext } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Operator, Type } from './_types.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { TypeExpression } from '../../../../parser/types.js';
import type { ExpressionLite } from '../../../../parser/expressions/index.js';

export class TypeInferenceTypeExpressionWalkerPlugin extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & TypeExpression<Type<any>>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
    function (expression: LocatedASTNode): expression is Located & TypeExpression<Type<any>>
    {
        return 'type' in expression && expression.type === 'type-expression';
    },
    function (
        statement: Located & TypeExpression<Type<any>>,
        context: TypeInferenceContext<any>,
        walker: TypeInferenceAnalyzer<any>
    )
    {
        if (statement.internalType)
            context.setType(statement, statement.internalType);

        return context.pass(statement);
    })
{

}


export class TypeInferenceOperatorWalkerPlugin extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & Operator<any>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>('inferType',
    function (expression: LocatedASTNode): expression is Located & Operator<any, ExpressionLite>
    {
        return 'type' in expression && (expression as Located & Operator<any>).kind === 'function';
    },
    function (
        statement: Located & Operator<any>,
        context: TypeInferenceContext<any>,
        walker: TypeInferenceAnalyzer<any>
    )
    {
        context.setType(statement, statement);

        return context.pass(statement);
    })
{

}
