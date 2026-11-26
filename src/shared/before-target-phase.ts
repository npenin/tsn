/**
 * `before-target`: a no-op pipeline phase that marks the boundary between the target-independent analyses
 * (type inference, ownership, ...) and the target backends (`llvm-lower`, ...).
 *
 * - Analyses that must run before any backend declare `[..., theirPhase, 'before-target']`.
 * - A backend declares `['before-target', <its first phase>, ...]`.
 *
 * so neither side names the other's phases. The phase list is a topological merge of the extensions' lists
 * (only consecutive pairs become edges), which is why a shared anchor is needed to pin an order.
 *
 * Rule 7 (one root per phase): the root is registered once, by the base extension, which is always loaded.
 * It is inert unless an extension puts `before-target` in its `phases`.
 */

import type { PipelineContext, PipelineRunResult } from '../pipeline/types.js';

export const BEFORE_TARGET_PHASE = 'before-target' as const;

export class BeforeTargetPhaseRoot
{
    readonly phaseRoot = BEFORE_TARGET_PHASE;

    ['can_before-target'](): boolean
    {
        return true;
    }

    ['before-target'](node: unknown, context: PipelineContext<'before-target'>): PipelineRunResult<unknown>
    {
        return context.pass(node);
    }
}
