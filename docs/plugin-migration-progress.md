# Plugin Migration Progress (Legacy -> New Architecture)

Last updated: 2026-03-05 (session continued)
Owner: Copilot (GPT-5.3-Codex)

## Core Requirement (authoritative)
- Upgrade legacy plugins to the new architecture.
- Do **not** add compatibility bridges.
- Continue from current in-progress files:
  - `src/compiler/semantic/type-inference.ts`
  - `src/compiler/semantic/walkers/type-inference/function-declaration.ts`
  - `src/compiler/semantic/walkers/type-inference/return-statement.ts`
  - (adjacent validation impact) `src/test/e2e-compiler.test.ts`

## Scope for current migration slice
- Target: parser-first migration, then statement parser plugins.
- Goal: convert legacy parser/statement plugins to native phase-driven parser contract:
  - `can_parse(source, context, parser, previous?)`
  - `parse(source, context, parser, previous?)`
- Constraint: keep behavior stable while removing legacy-only method shapes.

## Current Status
- [x] Collected architecture baseline from `docs/config-driven-architecture-memory.md`.
- [x] Audited current in-flight diffs and identified unrelated workspace noise.
- [x] Confirmed pipeline contracts in `src/pipeline/types.ts` / `src/pipeline/runner.ts`.
- [x] Confirmed legacy orchestration still active in `src/compiler/compiler.ts`.
- [x] Aligned on requirement change: **no bridge approach**.
- [x] Refactor `LLVMIRTypeInferenceAnalyzer` to native new-architecture contract (phase-native methods added).
- [x] Upgrade type-inference walkers to match new contract end-to-end (current slice).
- [~] Verify with `pnpm build` then targeted tests.

### In-Progress Delta (this session)
- Parser core + parser plugins migrated toward the new parse contract.
  - Updated parser dispatch wiring in `src/parser/parser.ts` to pass parse context/root parser into plugin checks/execution.
  - Migrated parser expression plugins to contract-compatible signatures and context threading:
    - `src/parser/plugins/prefix-plugin.ts`
    - `src/parser/plugins/suffix-plugin.ts`
    - `src/parser/plugins/infix-plugin.ts`
    - `src/parser/plugins/number-plugin.ts`
    - `src/parser/plugins/identifier-plugin.ts`
    - `src/parser/plugins/type-plugin.ts`
    - `src/parser/plugins/type-union-plugin.ts`
    - `src/parser/plugins/ternary-plugin.ts`
    - `src/parser/plugins/as-operator-plugin.ts`
    - `src/parser/plugins/call-plugin.ts`
    - `src/parser/plugins/member-plugin.ts`
    - `src/parser/plugins/indexer-plugin.ts`
    - `src/parser/plugins/new-plugin.ts`
    - `src/parser/plugins/non-null-assertion-plugin.ts`
    - `src/parser/plugins/json-plugin.ts`
    - `src/parser/plugins/array-type-plugin.ts`
- Statement parser plugin migration started and advanced.
  - Converted legacy `canHandle/handle` statement parsers to `can_parse/parse` + `ParseContext` threading:
    - `src/compiler/plugins/statements/return-statement.ts`
    - `src/compiler/plugins/statements/while-statement.ts`
    - `src/compiler/plugins/statements/switch-statement.ts`
    - `src/compiler/plugins/statements/type-alias-declaration.ts`
    - `src/compiler/plugins/statements/import-declaration.ts`
    - `src/compiler/plugins/statements/interface-declaration.ts`
    - `src/compiler/plugins/statements/variable-declaration.ts`
    - `src/compiler/plugins/statements/continue-statement.ts`
    - `src/compiler/plugins/statements/expression-statement.ts`
    - `src/compiler/plugins/statements/if-statement.ts`
    - `src/compiler/plugins/statements/function-declaration.ts`
    - `src/compiler/plugins/statements/for-statement.ts`
    - `src/compiler/plugins/statements/enum-declaration.ts`
    - `src/compiler/plugins/statements/export-declaration.ts`
    - `src/compiler/plugins/statements/class-property.ts`
    - `src/compiler/plugins/statements/break-statement.ts`
    - `src/compiler/plugins/statements/class-declaration.ts`
    - `src/compiler/plugins/statements/class-method.ts`
    - `src/compiler/plugins/statements/class-accessor.ts`

### Verification Log
- `pnpm build` executed repeatedly during migration.
- Result: build still failing, but parser-plugin errors were progressively reduced; current blockers are concentrated in:
  - remaining statement-plugin migration fallout (class/member family and related extensions)
  - pipeline typing in `src/pipeline/runner.ts`
  - `src/shared/compile-to-llvm.ts`
  - tests still using legacy parser signatures (many files under `src/test/**`)

### In-Progress Delta (latest)
- Continued contract alignment for parser and extension surfaces:
  - `src/parser/parser.ts` now supports context-aware parsing and ongoing compatibility updates.
  - `src/shared/extensions.ts` updated to align full-chain parse signatures with context-aware parser API.
  - `src/shared/statement-plugin.ts` updated to support mixed parser/emit statement plugin migration states.
  - `src/compiler/llvm/emit-plugin.ts` emit phase contract normalized toward compiler-result output.
  - `src/compiler/plugins/operators/operator-base.ts` refactored away from strict conflicting interface coupling during migration.
- Current compile failures have shifted toward:
  - pipeline runner generic/type model (`src/pipeline/runner.ts`)
  - extension/emit typing cohesion (`src/shared/extension-loader.ts`, `src/shared/extensions.ts`)
  - remaining test adaptation to phase-native plugin APIs (`src/test/**`, notably pipeline runner and turtle suites).

## Decisions Log
1. Migration strategy is incremental by feature slice (type inference first), then broader semantic analyzers.
2. No compatibility bridge layer will be introduced in this workstream.
3. Keep edits surgical to in-progress files to reduce regression risk.

## Next Actions (immediate)
1. Stabilize `src/pipeline/runner.ts` type model to remove generic conflicts and duplicate declarations.
2. Finalize emit/extension typing cohesion between `EmitPlugin`, `CompilerExtension`, and extension loader registries.
3. Adapt remaining tests (`pipeline-runner`, `e2e`, `turtle`) to phase-native APIs after core typing settles.
4. Re-run `pnpm build` after each batch and log blocker deltas here.

## Resume Checklist
When resuming, do this order:
1. Re-open this file and confirm requirement still says “no bridge”.
2. Check git diff for parser + statement plugin files touched in this log.
3. Run `pnpm build` to catch migration breakage quickly.
4. Continue with remaining unchecked items in “Current Status”.
