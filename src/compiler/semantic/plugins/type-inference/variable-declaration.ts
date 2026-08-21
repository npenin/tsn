import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import { extendWalker } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Type } from './_types.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ExpressionLite } from '../../../../parser/expressions/index.js';

export const BaseFactory = function <TNative>()
{

    return extendWalker<'inferType', TypeInferenceContext<TNative>, LocatedASTNode, Located & VariableDeclaration<Type<TNative>>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite>('inferType',
        function (expression: LocatedASTNode): expression is Located & VariableDeclaration<any>
        {
            return 'statementKind' in expression && expression.statementKind === 'variable-declaration';
        },
        function (
            statement: Located & VariableDeclaration<Type<TNative>>,
            context: TypeInferenceContext<TNative>,
            walker
        )
        {
            if (statement.initializer)
            {
                const initializer = walker.inferType(statement.initializer, context, walker);
                augmentResults(context, initializer)
                if (initializer.success && initializer.output)
                    statement.initializer = initializer.output as Located & ExpressionLite;
            }

            const declaredType = statement.declaredType;
            const inferredType = declaredType
                ?? (statement.initializer ? context.getType(statement.initializer) : undefined);

            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for variable declaration');

            if (statement.name)
            {
                context.registerVariable({
                    name: statement.name,
                    type: inferredType,
                    mutable: !!statement.mutable,
                    exported: false,
                });
            }

            context.setType(statement, inferredType);
            if (statement.initializer)
            {
                context.setType(statement.initializer, inferredType);
            }

            return context.pass(statement);
        });
}

export class TypeInferenceVariableDeclarationWalkerPlugin
    extends BaseFactory<any>()
{

}

export class LLVMTypeInferenceVariableDeclarationWalkerPlugin
    extends BaseFactory<LLVMIRType>()
{

}
