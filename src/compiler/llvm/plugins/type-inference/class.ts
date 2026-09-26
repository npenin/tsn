import type { ExpressionLite } from '../../../../parser/expressions/expression.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
import type { ParameterExpression } from '../../../../parser/expressions/parameter-expression.js';

import type { TypeInferenceContext } from '../../../semantic/plugins/type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i32Type, voidType, type LLVMIRFunction, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import type { ClassDeclaration, ClassMethod, ClassProperty, Statement } from '../../../../parser/statements/index.js';
import { extendWalker, type PipelineRunResult } from '../../../../pipeline/types.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { LLVMTypeInferenceContext } from '../../emit-plugin.js';

export class TypeInferenceClassDeclarationPlugin
    extends extendWalker<'llvmInferType', LLVMTypeInferenceContext, LocatedASTNode, Located & ClassDeclaration<LLVMIRType>, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer>('llvmInferType',
        function (expression: LocatedASTNode): expression is Located & ClassDeclaration<LLVMIRType>
        {
            return 'statementKind' in expression && expression.statementKind === 'class-declaration';
        },

        function (
            classDecl: Located & ClassDeclaration<LLVMIRType>,
            context: LLVMTypeInferenceContext,
            composer: TypeInferenceAnalyzer
        )
        {
            const referencedClassNames = new Set<string>();
            for (const prop of classDecl.properties)
            {
                augmentResults(context, composer.llvmInferType(prop as Located & ClassProperty<LLVMIRType>, context, composer))
                const propType = prop.type!;

                if (propType.kind !== 'native')
                    throw new Error(`Expected native type for property ${prop.name}, got ${propType.kind}`);

                if (propType.native.kind == 'ptr' && propType.native.to.kind === 'struct')
                {
                    const classMatch = propType.native.to.name.match(/%class\.([A-Za-z_][A-Za-z0-9_]*)\*/);
                    if (classMatch?.[1] && classMatch[1] !== classDecl.name)
                    {
                        referencedClassNames.add(classMatch[1]);
                    }
                }
            }

            // for (const referencedClass of referencedClassNames)
            // {
            //     const opaqueDecl = `%class.${referencedClass} = type opaque`;
            //     if (!opaqueClassTypes.has(opaqueDecl))
            //     {
            //         context.module?.globals.push({
            //             kind: 'global',
            //             name: `%class.${referencedClass}`,
            //             type: { kind: 'opaque' }
            //         });
            //         opaqueClassTypes.add(opaqueDecl);
            //     }
            // }

            // const llvmFieldTypes = classDecl.properties
            //     .map(prop => prop.type?.internalType!)

            // const structType = `%class.${classDecl.name} = type { ${llvmFieldTypes} }`;
            // context.module?.globals.push({
            //     kind: 'global',
            //     name: `%class.${classDecl.name}`,
            //     type: { kind: 'type', fields: llvmFieldTypes }
            // });

            // context.registerClassFields(classDecl.name, classDecl.properties.map(prop => ({
            //     name: prop.name,
            //     type: prop.type?.internalType!
            // })));

            if (classDecl.constructor)
            {
                context.enterScope(classDecl.constructor);

                context.registerVariable({
                    name: 'this',
                    type: { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: `class.${classDecl.name}`, fields: [] } } },
                    mutable: false,
                    exported: false,
                });
                augmentResults(context, composer.llvmInferType(classDecl.constructor as Located & ClassMethod<LLVMIRType>, context, composer))

                context.exitScope(classDecl.constructor);

                context.setType(classDecl.constructor, { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: `class.${classDecl.name}`, fields: [] } } });
            }

            for (const method of classDecl.methods)
            {
                context.enterScope(method);

                context.registerVariable({
                    name: 'this',
                    type: { kind: 'native', native: { kind: 'ptr', to: { kind: 'struct', name: `class.${classDecl.name}`, fields: [] } } },
                    mutable: false,
                    exported: false,
                });
                augmentResults(context, composer.llvmInferType(method, context, composer))

                context.exitScope(method);
            }
            return context;
        })
{

}
