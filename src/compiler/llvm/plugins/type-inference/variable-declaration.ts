import type { VariableDeclaration } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import { extendWalker, type PhaseName } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LiteralType, Type } from '../../../semantic/plugins/type-inference/_types.js';
import type { LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';

export const BaseFactory = function <TNative, TPhase extends PhaseName>(phase: TPhase)
{
    return extendWalker<TPhase, TypeInferenceContext<TNative, TPhase>, LocatedASTNode, Located & VariableDeclaration<TNative>, LocatedASTNode>(phase,
        function (expression: LocatedASTNode): expression is Located & VariableDeclaration<TNative>
        {
            return 'statementKind' in expression && expression.statementKind === 'variable-declaration';
        },
        function (
            statement: Located & VariableDeclaration<TNative>,
            context: TypeInferenceContext<TNative, TPhase>,
            walker
        )
        {
            if (statement.initializer)
            {
                augmentResults(context, (walker as any)[phase](statement.initializer, context, walker))
            }

            const declaredType = statement.declaredType;
            let inferredType = declaredType;

            if (statement.initializer)
            {
                inferredType = context.getType(statement.initializer);
                if (statement.mutable && inferredType?.kind === 'literal')
                    inferredType = inferredType.parent;

            }
            if (!inferredType)
                return context.reportRecoverableError('Could not infer type for variable declaration');

            if (typeof statement.name === 'string')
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
    extends BaseFactory<Type<LLVMIRType>, 'inferType'>('inferType')
{

}

export class LLVMTypeInferenceVariableDeclarationWalkerPlugin
    extends BaseFactory<LLVMIRType, 'llvmInferType'>('llvmInferType')
{

}
