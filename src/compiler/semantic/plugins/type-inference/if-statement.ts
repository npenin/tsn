import type { ExpressionLite } from '../../../../parser/expressions/expression.js';

import type { IfStatement, Statement } from '../../../../parser/statements/index.js';
import type { TypeInferenceContext } from '../type-inference.js';
import type { TypeInferenceAnalyzer } from '../type-inference.js';
import { i64Type, type LLVMIRType } from '../../../../llvm-adapter/llvm-ir-ast.js';
import { extendWalker } from '../../../../pipeline/types.js';
import { augmentResults } from '../../../../pipeline/runner.js';
import type { Located, LocatedASTNode } from '../../../../shared/extensions.js';
import { stringType, unknownType, type Type, type UnionType } from './_types.js';
import { ExpressionType } from '../../../../parser/expressions/expression-type.js';
// import { narrowCondition, narrowKeyOf } from './_type-match.js';
export class TypeInferenceIfStatementWalkerPlugin
    extends extendWalker<'inferType', TypeInferenceContext<any>, LocatedASTNode, Located & IfStatement, LocatedASTNode, LocatedASTNode, Located & ExpressionLite, TypeInferenceAnalyzer<any>>
        ('inferType', function (expression: LocatedASTNode): expression is Located & IfStatement
        {
            return 'statementKind' in expression && expression.statementKind === 'if';
        },
            function (
                this: TypeInferenceIfStatementWalkerPlugin,
                statement: Located & (IfStatement),
                context: TypeInferenceContext<any>,
                walker: TypeInferenceAnalyzer<any>
            )
            {
                const conditionResult = walker.inferType(statement.condition, context, walker);
                augmentResults(context, conditionResult);
                if (conditionResult.success && conditionResult.output)
                    statement.condition = conditionResult.output as Located & ExpressionLite;



                // Narrowing comes from the condition's SHAPE, not its type —
                // context.getType(statement.condition) would just be
                // boolean/i1, not useful here. narrowCondition pattern-matches
                // statement.condition directly (x === undefined, instanceof,
                // &&, !, custom type guards).
                // const narrowing = narrowCondition(statement.condition, {
                //     keyOf: narrowKeyOf,
                //     typeOf: (expr) => context.getType(expr) ?? unknownType,
                // });


                // ── then-branch: shadow narrowed types for its duration ────
                // applyNarrowing(context, statement.thenBranch, narrowing.whenTrue);
                const thenResult = walker.inferType(statement.thenBranch, context, walker);
                augmentResults(context, thenResult);
                if (thenResult.success && thenResult.output)
                    statement.thenBranch = thenResult.output as Located & Statement;
                // context.exitScope(statement.thenBranch);

                // ── else-branch, if present: same, with the complementary facts ──
                if (statement.elseBranch)
                {
                    // applyNarrowing(context, statement.elseBranch, narrowing.whenFalse);
                    const elseResult = walker.inferType(statement.elseBranch, context, walker);
                    augmentResults(context, elseResult);
                    if (elseResult.success && elseResult.output)
                        statement.elseBranch = elseResult.output as Located & Statement;
                    // context.exitScope(statement.elseBranch);
                }
                // No else, but the then-branch always returns/throws: the
                // ONLY way execution reaches code after this if-statement is
                // via the false path, so whenFalse's facts apply to the
                // surrounding (still-current) scope from here on — this is
                // exactly your `if (separator === undefined) { return ...; }`
                // guard-clause case, narrowing `separator` for the rest of
                // the function body.
                else if (blockAlwaysTerminates(statement.thenBranch))
                {
                    // for (const [key, narrowedType] of narrowing.whenFalse)
                    // {
                    //     const existing = context.lookupVariable(key);
                    //     if (existing)
                    //         existing.type = narrowedType;
                    //     // context.registerVariable({
                    //     //     name: key,
                    //     //     type: narrowedType,
                    //     //     mutable: existing?.mutable ?? false,
                    //     //     exported: false,
                    //     // });
                    // }
                }

                return context;
            }
        )
{
}

/** Registers narrowed types into a fresh scope tied to `branch`, shadowing
 *  whatever's in the enclosing scope for the duration of that block. Caller
 *  is responsible for calling context.exitScope(branch) once the branch has
 *  been walked — kept separate rather than wrapped here so the walker call
 *  in between can still run with the narrowed types in effect. */
function applyNarrowing(context: TypeInferenceContext<any>, branch: Located & Statement, facts: Map<string, Type<any>>): void
{
    context.enterScope(branch);
    for (const [key, narrowedType] of facts)
    {
        // ADAPT: assumes context exposes a getter symmetric to
        // registerVariable, so the shadow preserves the original binding's
        // mutability rather than silently hardcoding one. If no such getter
        // exists, this falls back to `mutable: false` — see the caveat below.
        const existing = context.lookupVariable(key);
        context.registerVariable({
            name: key,
            type: narrowedType,
            mutable: existing?.mutable ?? false,
            exported: false,
        });
    }
    context.exitScope(branch);
}

/** Conservative, sound-by-construction: only ever says "yes, this block
 *  definitely terminates" when it's certain — false in any ambiguous case,
 *  never the reverse. ADAPT: assumes statementKind values 'return'/'throw'/
 *  'continue'/'break'/'block'/'if', and a Block's statements live in
 *  `.statements` — adjust to your actual Statement AST. */
function blockAlwaysTerminates(stmt: Partial<Located> & Statement): boolean
{
    const s = stmt as any;
    switch (s.statementKind)
    {
        case 'return':
        case 'throw':
        case 'continue':
        case 'break':
            return true;
        case 'block':
            return s.statements.length > 0 && blockAlwaysTerminates(s.statements[s.statements.length - 1]);
        case 'if':
            // Only certain if BOTH branches terminate — a bare `if` with no
            // else never counts, since the false path can fall through.
            return !!s.elseBranch && blockAlwaysTerminates(s.thenBranch) && blockAlwaysTerminates(s.elseBranch);
        default:
            return false;
    }
}