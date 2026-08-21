import type { ExpressionLite } from "../../../parser/expressions/expression.js";
import type { Program, Statement } from "../../../parser/statements/index.js";
import { PhaseHolder, type PhaseSupport, type PipelineContext, type PipelineRunResult } from "../../../pipeline/index.js";
import type { IsSupported, SupportedWalk } from "../../../pipeline/types.js";
import type { Located, LocatedASTNode } from "../../../shared/extensions.js";


export type SerializePlugin<T extends LocatedASTNode> = PhaseSupport<
    'serialize',
    PipelineContext<'serialize'>,
    LocatedASTNode,
    T,
    string[],
    string[],
    Partial<Located> & ExpressionLite
>;