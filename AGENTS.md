# Project Guide for AI Agents — `compiler`

This file explains the whole project: what it does, how the code is laid out, how data moves through it, and how to change it safely. Read it before you edit anything.

It was written on 2026-11-12, on branch `move-narrowing-to-types`. Section 13 lists what was broken at that time.

---

## 0. The 12 rules you must not break

1. **Build before you test.** Tests run from `dist/`, not from `src/`. Run `pnpm build` (which runs `tsc`) and then the tests.
2. **`tsc` emits files even when it reports errors.** A build can "finish" and still leave you with broken JS. Always read the `tsc` output and check that it has zero `error TS` lines.
3. **Imports in `.ts` files must end in `.js`.** Write `import { X } from './foo.js'`, even though the file on disk is `foo.ts`. The project is ESM with `"module": "nodenext"`.
4. **Never add a language feature by editing the core** (`compiler.ts`, `parser.ts`, `runner.ts`). Add a plugin, or an operator declaration, and register it in an extension bundle in `src/extensions/*.ts`.
5. **Operators are data, not classes.** To add or change an operator, add an `Operator` object to an `operators` array and register it with `operatorPlugin(...)`. Do not create one plugin class per symbol. The `src/compiler/plugins/operators/*._ts` files are dead legacy code.
6. **Files ending in `._ts` are disabled.** TypeScript does not compile them. Do not import them, and do not "fix" them unless you were asked to.
7. **Each phase has exactly one root plugin.** If you register a second plugin with the same `phaseRoot`, the run fails with "Multiple root plugins registered".
8. **Every `enterScope(node)` needs a matching `exitScope(node)`, with the same node, in LIFO order.** If they don't match, the context throws.
9. **Keep narrowing local to the operator.** The operator's `narrow` hook produces the narrowing information. Do not write a central function that pattern-matches conditions from the outside. That design was tried and rejected twice.
10. **Keep `src/` next to `dist/`.** The string runtime (`src/compiler/plugins/ecmascript-base/string.ts`, `uint8array.ts`) is compiled as source code *by the compiler itself*, and it is located through `import.meta.resolve('../../../../src/...')`.
11. **Don't trust the other top-level markdown files without checking.** `PROJECT_SUMMARY.md`, `CHEAT_SHEET.md`, `QUICK_REFERENCE.md`, `NAME_MANGLING*.md`, `GENERATOR_PLUGIN_REFACTORING.md`, `COMPLETION_CHECKLIST.md`, most of `docs/*.md`, and parts of `claude-memory.md` describe older designs. Some of the paths they mention, such as `src/compiler/codegen/` and `main.ts`, do not exist anymore. When they disagree with this file, trust the code, then this file.
12. **Don't commit generated junk.** The repository root holds outputs such as `out.ll`, `out.o`, `a.out`, `*.ll`, `*.o`, `sumExecutable`, `tmp.log` and `.build.log`. Leave them alone unless you are asked to clean up.

---

## 1. What this project is

It is a **plugin-based compiler written in TypeScript**. It compiles a **TypeScript-like language** (files usually end in `.tsn`) to **LLVM IR**. From there it can call the system LLVM toolchain to build a **native executable**.

Almost every language feature comes from a plugin: tokens, operators, statements, type rules and code generation. If no plugins are loaded, the parser recognises nothing at all.

Here is an example of the source language (from `examples/hello-world.tsn`):

```ts
import { puts } from 'std:libc';

export function main(): i32
{
    puts("Hello world" + "\n");
    if (true)
    {
        return 0 as i32;
    }
}
```

Things to know about the language:
- Native integer types are written `i32`, `u32`, `u8` and `ptr` (declared in `src/llvm.d.ts` as branded numbers). A literal often needs a cast, as in `0 as i32`.
- `std:libc` is a built-in pseudo-module that exposes C functions (`puts`, `printf`, `calloc`, `memcpy`, `fopen`, …). Its definitions are in `src/compiler/llvm/plugins/stdlib-handler.ts`.
- Strings are `ECMAScriptString` objects, and `+` on strings calls `ECMAScriptString.concat`. That class is written in this same language and compiled as a runtime module (see section 9.3).

### Tech stack
| Item | Value |
|---|---|
| Runtime | Node 24 (`mise.toml`). Node 25 also works. |
| Package manager | pnpm (workspace includes `vscode/*`) |
| Language | TypeScript 7 (`tsc`), strict, ESM, `nodenext` |
| Only runtime dependency | `@akala/core` |
| Tests | built-in `node:test` + `node:assert` |
| Native toolchain (optional) | `llc`, `clang` (or `musl-gcc`), `wat2wasm` |

---

## 2. Commands

```bash
pnpm build                     # tsc -> dist/   (check for "error TS" lines!)
pnpm test                      # node --test dist/**/*.test.js
pnpm test:watch
node --enable-source-maps --test dist/test/precedence.test.js   # one test file

# CLI (after building)
node dist/cli.js examples/hello-world.tsn -o out.ll         # LLVM IR
node dist/cli.js file.tsn -t x64 -o myexe                   # native (needs llc + clang)
node dist/cli.js file.tsn -r                                # build + run
node dist/cli.js file.tsn --import-tree                     # print import graph, exit 1 on cycles
```

CLI flags (from `src/cli.ts`):
- `-o, --output`
- `-t, --target` with `llvm-ir` (default), `x64`, `arm64` or `web`
- `--runtime` with `libc` or `musl`
- `-O`, `-g`
- `-p, --preset` with `none`, `minimal`, `basic` or `full`
- `-e, --extension <path>` (repeatable)
- `-c, --config <file>`
- `-r, --run`
- `--import-tree`
- `-h`

> ⚠️ **The default preset is `none`.** The help text says `full`, but that is wrong. In practice the CLI still works because it **automatically loads `./compiler.config.json` from the current working directory**. That file loads the extensions `compiler/base`, `compiler/math`, `compiler/logic`, `compiler/core-statements`, `compiler/typescript` and `compiler/llvm`, which are package self-references resolved through the `exports` map in `package.json` → `dist/extensions/*.js`. **Run the CLI from the repository root**, or pass `-c` or `-p full`.

---

## 3. Directory map (what lives where)

```
src/
  cli.ts                     CLI entry: args, presets, config, runs the pipeline, writes .ll, calls llc/clang
  index.ts                   Public exports + llvmSerialize(module, loader)
  language-service.ts        Parse-only service used by the VS Code server (diagnostics + semantic tokens)
  llvm.d.ts                  Global declarations of native types (i32, u32, u8, …) for source files

  pipeline/                  ★ The generic phase/plugin engine (read this first)
    types.ts                 PhaseName, PipelineContext, PipelineRunResult, PhaseSupport, PhaseHolder, extendWalker
    runner.ts                PipelineRunner (runs phases in order), augmentResults
    plugin-registry.ts       PluginRegistry: finds the plugin(s) that can handle a node
    context.ts               DefaultPipelineContext, DefaultPipelineContextWithScope (scopes/variables)

  shared/
    extension-loader.ts      ExtensionLoader: registers plugins by phase, loads extensions from config/CLI
    extensions.ts            Extension metadata, Located/LocatedASTNode, CompilerExtension union
    operator-registry.ts     ★ OperatorRegistry + operatorPlugin(...)
    parser-plugin.ts         ParserPlugin / PostfixPlugin / CachedParserPlugin interfaces
    SemanticContext.ts       Context with getType/setType (WeakMap) used by type phases
    compile-to-llvm.ts       Helper used by tests: compiler.compile(...) + serialize
    import-cycle-tool.ts     buildImportGraph / renderImportTree (for --import-tree)
    (others)                 Small interfaces, some legacy

  parser/                    ★ Pratt parser
    parser.ts                StringCursor, ParseContext (mode stack), Parser (root of 'parse' phase)
    plugins/                 Expression-level parser plugins (number, identifier, infix, prefix, delimited, …)
    plugins/type/            Plugins for type positions (named types, generics, unions `|`, intersections `&`)
    plugins/type-definition/ Plugins for 'type-definition' mode
    expressions/             AST expression classes (BinaryExpression, CallExpression, …) + ExpressionType enum
    statements/index.ts      AST statement interfaces (IfStatement, FunctionDeclaration, ClassDeclaration, …)
    helpers/token.ts         Token class (keyword/symbol matching with a "follow" regex)
    helpers/block-plugin.ts  Base classes for `{ … }` blocks and delimited/string expressions
    types.ts                 SourcePosition/SourceSpan, Scope, VariableInfo, OwnershipState

  compiler/
    compiler.ts              Compiler class: builds options + computes the phase order; compile(source)
    types.ts                 CompilationTarget enum, CompilationOptions
    plugins/statements/      Statement parser plugins (if, while, for, function, class, import, export, …)
    plugins/ecmascript/      TS/ES-specific parser plugins (lambda, interface, type alias, comments, typeof…)
    plugins/ecmascript-base/ ★ Operator declaration arrays (number, boolean, u32, u8, i1, string) AND
                             the runtime source modules string.ts / uint8array.ts / number.ts
    plugins/serialize/       narrowKeyOf(expr): turns `x`, `x.y` into a key string for narrowing
    plugins/operators/*._ts  DEAD legacy operator classes (ignore)
    semantic/
      plugins/type-inference.ts         Root of the 'inferType' phase (TypeInferenceAnalyzer)
      plugins/type-inference/_types.ts  ★ The Type<Kind> union, Operator types, BuiltInTypes
      plugins/type-inference/_type-match.ts ★ Type algebra: typesEqual, isAssignableTo, findOverload, specialize*
      plugins/type-inference/_narrowing.ts  Narrowing helpers + comparison operators (===, !==, <, …)
      plugins/type-inference/_implicit-casts.ts  Inserts `<>` cast nodes
      plugins/type-inference/*.ts       One plugin per node kind (binary, call, member, class, if, …)
      plugins/resolve-import/root.ts    Root of 'resolveImport' phase; multi-file compilation
      plugins/{expressions,parser,statements,operators}/  Generic "walker" plugins (traversal)
      ownership.ts, walkers/            Ownership/lifetime/borrow analyzers (phases exist but DISABLED)
    llvm/
      codeGenerator.ts       Root of 'emit' phase (LLVMCodeGenerator)
      codeGenContext.ts      LLVMCodeGenContext: SSA, labels, blocks, variables, name mangling
      lowering.ts            Root of 'llvm-lower' phase + lowering plugins
      emit-plugin.ts         LLVMEmitPlugin base class
      plugins/type-inference.ts + type-inference/  Root of 'llvmInferType' (semantic Type -> LLVM type)
      plugins/stdlib-usage.ts, string-usage.ts      Roots of 'llvm-stdlib-usage' / 'llvm-string-usage'
      plugins/stdlib-handler.ts   StandardLibraries table (std:libc, node:fs, …)
      plugins/{parser,expressions,statements,operators}/  Emit plugins (AST -> LLVM IR objects)

  llvm-adapter/
    llvm-ir-ast.ts           ★ LLVM IR as plain TS objects (LLVMIRModule, LLVMIRInstruction, LLVMIRType, …)
    ssa.ts                   Global SSA counter (nextSSA/resetSSA)
    serializer/              'llvm-serialize' phase: one render plugin per instruction kind -> text
    ir.ts                    Old string-based IR builder (legacy)

  extensions/                ★ Extension bundles (lists of plugin instances)
    base.ts, math.ts, logic.ts, core-statements.ts, typescript.ts, llvm.ts, native-class.ts, presets.ts

  stdlib/*.d.ts              Type declarations for libc and number brands
  test/                      node:test suites (+ test/turtle/: a toy "turtle graphics" DSL built from plugins)

vscode/extension, vscode/server   VS Code client + language server (uses language-service.ts)
examples/                          Sample .tsn programs (+ multi-file math/matrix/main example)
extensions/                        Example external extensions (power-operator.ts, print-statement.ts) – not compiled by tsc
docs/                              Older design docs (partly stale)
```

---

## 4. The core idea: phases and duck-typed plugins

### 4.1 Phases
A compile is a sequence of **phases**. Phase names are listed in `PhaseName` (`src/pipeline/types.ts`):

```
parse | resolveImport | inferType | llvm-lower | llvm-stdlib-usage | llvm-string-usage |
ownership | lifetime | borrow-checker | llvmInferType | emit | llvm-serialize | serialize | walk
```

`walk` is not a real phase. It is the name of the **generic traversal** that every phase can fall back on (see 4.3).

### 4.2 A plugin is any object with two methods named after a phase
For phase `X`, a plugin has:

```ts
can_X(node, context, root, previous?, minPrecedence?): boolean   // "can I handle this node?"
X(node, context, root, previous?, minPrecedence?): PipelineRunResult<Output>   // "handle it"
```

Examples: `can_parse` / `parse`, `can_inferType` / `inferType`, `can_emit` / `emit`, `'can_llvm-lower'` / `'llvm-lower'`. Names with a dash must be written as string keys.

`ExtensionLoader.registerPlugin` (`src/shared/extension-loader.ts`) walks the plugin's prototype chain, finds every method that starts with `can_`, and files the plugin under each such phase. A single object can therefore join several phases. Parser plugins usually also implement `can_walk` / `walk`.

The `root` argument (also called `composer` or `walker` in the code) is the phase's root plugin. **Recurse into children by calling `root.<phase>(child, context, root)`**, or `root.walk(child, context, root)`. Never call a child plugin directly.

### 4.3 Root plugins, `PhaseHolder`, and dispatch order
- Each phase needs exactly **one root plugin**: an object with `readonly phaseRoot = '<phase>'`. `PipelineRunner` calls `root.createContext?.(...)`, then `root.initialize(loader)`, then `root[phase](artifact, ctx, root)`, then `root.finalize?.(ctx)`.
- Most roots extend **`PhaseHolder`** (`src/pipeline/types.ts`). `PhaseHolder.walk(node, …)`:
  1. tries `pluginOverrideRegistry` first (plugins the root registers itself in `firstTimeInitialize`);
  2. otherwise tries `pluginRegistry` (every plugin the loader has for this phase, **plus every `walk` plugin**);
  3. calls the matched plugin's `<phase>` method if it has one, otherwise its generic `walk`.
- `PluginRegistry.walker` (`src/pipeline/plugin-registry.ts`) decides what happens when several plugins match. The one with the highest numeric **`precedence`** property wins. If there is still a tie, a plugin with a phase-specific `can_<phase>` beats a plugin that only has `can_walk`. Anything else is reported as the error **"Multiple plugins matched"**. If nothing matches you get "No plugin handled …".

> Because `walk` plugins join every phase as fallbacks, a node kind with no dedicated plugin for a phase is still traversed through its generic `walk`. That is how, for example, the `resolveImport` phase reaches nested calls.

### 4.4 `extendWalker` helper (the usual way to write a phase plugin)
```ts
export class MyPlugin extends extendWalker('inferType',
    (node): node is Located & IfStatement => 'statementKind' in node && node.statementKind === 'if',  // can_inferType
    function (node, context, root) { /* … */ return context; },                                     // inferType
    { precedence: 0 } /* optional extra prototype props */) {}
```
`extendWalker(phase, can, run, proto?)` returns a constructor whose prototype holds `can_<phase>` and `<phase>`.

### 4.5 Results and errors (`PipelineRunResult` / `PipelineContext`)
Every handler returns a `PipelineRunResult<T>`:

```ts
{ success, canContinue, output?, diagnostics: PipelineDiagnostic[], executedPhases }
```

The context object is itself a result. Its main methods are:
- `context.pass(output)` → success carrying an output.
- `context.reportRecoverableError(msg, span?)` → sets `success = false` but compilation goes on. Use it for user errors.
- `context.reportUnrecoverableError(msg, span?)` → also sets `canContinue = false`.
- `reportWarning`, and `…WithCode(code, msg, span)` variants of all three.
- `augmentResults(target, other)` (`src/pipeline/runner.ts`) merges success flags and diagnostics. **Always `augmentResults(context, childResult)`** after recursing, or child errors are lost.
- `context.executedPhases.<phase>` gives you the context left by an earlier phase. For example, emit reads types from `executedPhases.llvmInferType`.

Return `context` (not `context.pass(x)`) when a handler has nothing new to output. The runner then keeps the previous artifact.

---

## 5. End-to-end flow (what happens when you run the CLI)

```
cli.ts main()
 ├─ parseArgs; auto-detect ./compiler.config.json
 ├─ runPipeline():
 │   ├─ loader = new ExtensionLoader()
 │   ├─ loadExtensionPreset(preset)           (none by default; full → Base, Math, Logic, CoreStatements, TypeScript, + LLVM)
 │   ├─ loader.loadFromConfig / loadFromCLI   (dynamic import of extension modules)
 │   ├─ compiler = new Compiler({...loader.options, ...options})   → computes options.phases (see 5.1)
 │   ├─ parser = new Parser(compiler.options); loader.registerPlugin(parser)   → Parser is the 'parse' root
 │   ├─ loader.initializeOptions(options)     → every operatorPlugin registers its operators into options.operators
 │   └─ result = ImportResolverAnalyzer.importModule(absPath, options)   → runs PipelineRunner on the file
 ├─ llvmSerialize(result.output.ir, loader)   → LLVM IR text (the 'llvm-serialize' phase, run separately)
 └─ write out.ll (+ one .ll per imported module); for x64/arm64/-r: llc → .o, clang/musl-gcc → executable
```

### 5.1 How the phase order is computed (`src/compiler/compiler.ts` constructor)
- Each extension may declare `phases: [{ name, enabled }]`. The constructor builds a dependency graph from the order inside each extension's list, topologically sorts it, always puts `parse` first and `emit` last, and inserts `resolveImport` before `inferType` if it is missing.
- If no extension declares phases, the fallback is `['parse','inferType','emit']`.
- The LLVM extension (`src/extensions/llvm.ts`) declares this order. Disabled phases are dropped:

  **`parse → resolveImport → inferType → llvm-lower → llvm-stdlib-usage → llvm-string-usage → llvmInferType → emit`**

  `ownership`, `lifetime` and `borrow-checker` are declared but `enabled: false`.
- `llvm-serialize` is **not** part of this list. `llvmSerialize()` in `src/index.ts` (or `compileToLLVM` in tests) calls it afterwards.

### 5.2 Root plugin for each phase
| Phase | Root class | File | Registered by |
|---|---|---|---|
| parse | `Parser` | `src/parser/parser.ts` | `cli.ts` / tests (`loader.registerPlugin(parser)`) |
| resolveImport | `ImportResolverAnalyzer` | `src/compiler/semantic/plugins/resolve-import/root.ts` | TypeScriptExtension |
| inferType | `TypeInferenceAnalyzer` (semantic) | `src/compiler/semantic/plugins/type-inference.ts` | TypeScriptExtension |
| llvm-lower | `LLVMLoweringAnalyzer` | `src/compiler/llvm/lowering.ts` | LLVM extension |
| llvm-stdlib-usage | `LLVMStdlibUsageAnalyzer` | `src/compiler/llvm/plugins/stdlib-usage.ts` | LLVM extension |
| llvm-string-usage | `LLVMStringUsageAnalyzer` | `src/compiler/llvm/plugins/string-usage.ts` | LLVM extension |
| llvmInferType | `TypeInferenceAnalyzer` (LLVM) | `src/compiler/llvm/plugins/type-inference.ts` | LLVM extension |
| emit | `LLVMCodeGenerator` | `src/compiler/llvm/codeGenerator.ts` | LLVM extension |
| llvm-serialize | `LLVMNodeRenderEngine` | `src/llvm-adapter/serializer/core-renderer.ts` | LLVM extension |

⚠️ **Two different classes are both named `TypeInferenceAnalyzer`.** One is the semantic `inferType` root and the other is the LLVM `llvmInferType` root. Check the import path before you use either.

### 5.3 Multi-file compilation (`resolveImport`)
- `options.compiledModules` is a `Map<absolutePath, PipelineRunResult<CompiledModuleInfo>>`. `CompiledModuleInfo` is `{ program, exports, imports, ir?, lastPhase? }`. It is shared by every module, and the parser stores the parsed `program` in it.
- `ImportResolverAnalyzer.resolveImport` does the following:
  1. collects imports from `import` declarations, `export … from`, `import('x')` calls and module-qualified `typeRef`s;
  2. runs each imported module through the phases **up to and including `resolveImport`**;
  3. topologically orders the modules by their runtime (non-type-only) imports, and **throws on a cycle**;
  4. runs the **remaining** phases on each module.
- `importModule(path, options)` returns the cached result if the path is already in the map. Pseudo-modules listed in `StandardLibraries` (`std:libc`, `node:fs`, …) get a synthesized program made of exported function declarations.
- At the start of `inferType`, imported names are registered as variables whose type is `{ kind:'typeRef', modulePath, name }`. They are resolved later through `context.modules.get(path).output.exports[name]`.
- Exports are recorded when an `exported` variable is registered (`registerVariable` in the semantic `createContext`).
- ⚠️ **Path resolution** (`resolveImportPath`): relative paths try the extensions **`.ts`, `.js`, `.lang`** in that order and otherwise fall back to `.ts`. **`.tsn` is not tried**, so `import './math'` does not find `math.tsn`.
- Emit-time **name mangling**: `LLVMCodeGenContext.mangleName(name, source)` builds `<source path with non-word chars → '_'>_<name>`. `ImportDeclarationEmitPlugin` registers `local → mangled` mappings, and `resolveName()` applies them. Names from the standard library are never mangled.

---

## 6. Parser (phase `parse`)

### 6.1 Building blocks (`src/parser/parser.ts`)
- **`StringCursor`**: wraps the source string plus an `offset`. Main methods:
  - `read(s)` consumes `s` if present;
  - `exec(regex)` matches only at the current offset;
  - `freeze()` returns a copy for look-ahead;
  - `skipWhitespaceAndComments(tokens)`;
  - `getPosition()`.
  - **Look-ahead pattern:** do `const view = source.freeze()`, test on `view`, and never move `source` inside `can_parse`.
- **`ParseContext`**: holds a **mode stack** (`enterMode(m)` / `exitMode(m)` / `currentMode`), plus `tokens[]`, which records `{start, end, type}` for semantic highlighting.
- **Modes in use:** `program`, `declaration`, `statements`, `expressions`, `type`, `type-definition`, `parameter`, `exports`, `class-members`, `comments`, `function`. A plugin's `can_parse` normally starts with `if (context.currentMode !== 'expressions') return false;`.

### 6.2 Parse loop
1. `Parser.parse` in mode `program` calls `parseProgram`, which parses each top-level statement in mode **`declaration`**.
2. `StatementDeclarationPlugin` (registered by Base) accepts a `declaration` and calls `parser.parseStatement`, which switches to mode **`statements`**.
3. Statement plugins (if, return, function, class, …) match keywords in `statements` mode. `ExpressionStatementPlugin` is the catch-all fallback.
4. `parser.parseExpression(source, ctx, minPrecedence = 1)` enters **`expressions`** and runs the **Pratt loop** `parseWithPostfix`:
   - **prefix/atom step**: `parse()` with no `previous`. Number, identifier, string, `(`, and prefix operators such as `!x`, `-x` and `await` are handled here.
   - **postfix loop** (`parsePostFix`): keep asking `findPostfixPlugin` for a plugin with `isPostfix = true` that accepts `previous`. Those plugins are `InfixPlugin` (all binary operators), `DelimitedPlugin` (calls `f(…)`, indexing `a[…]`, ternary `?:`), `SuffixPlugin`, `MemberPlugin` and `NonNullAssertionPlugin`. Each one compares the matched operator's precedence with `minPrecedence` **inside its own `can_parse`**.
5. `parser.parseType(...)` enters **`type`** mode, which handles type annotations. Type plugins return `Type` objects directly.

**Precedence rule:** an operator matches only if `operator.precedence > minPrecedence`. The right operand is parsed with `precedence` for a left-associative operator, or `precedence - 1` for a right-associative one. A **prefix** operator must parse its operand with its own precedence, or `!x || y` would wrongly parse as `!(x || y)`.

### 6.3 Keywords and tokens
- `parser.reservedKeywords` holds words that can never be identifiers. Every registered operator symbol is added to it. `parser.nonReservedKeywords` holds contextual keywords, such as `native`.
- `Token` (`src/parser/helpers/token.ts`): `new Token('if')` provides `can_parse(source, follow?)`, `parse(source, follow?)` and `registerKeyword(parser)`. A word token whose last character is alphanumeric requires a non-word character after it by default, so `if` does not match `iffy`.
- `parser.registerDelimiterPair(open, close, type, exclusive)` teaches `fastForwardToClosingPair` how brackets and strings nest. Delimited operators use it to look ahead.

### 6.4 Ambiguity
If two parser plugins accept the same input and neither has a higher `precedence`, parsing stops with a detailed **"Multiple plugins matched"** diagnostic. An optional `describeMatch()` on a plugin improves that message. To fix it, make one of the `can_parse` checks stricter (mode, `previous`, look-ahead), or give one plugin a higher `precedence`. `IdentifierPlugin` has `precedence = -1`, so keywords beat it.

---

## 7. Operators (`OperatorRegistry`)

### 7.1 Declaring operators
The `Operator` type is defined in `src/compiler/semantic/plugins/type-inference/_types.ts`. An operator is a **function type** (`kind: 'function'`, `parameters`, `returnType`, optional `typeParams`) **plus parsing metadata**:

| Field | Meaning |
|---|---|
| `operator` | Symbol. For `delimited`/`ternary` it's a comma-separated list of tokens: `'(,)'` (call), `'[,]'` (index), `'?,:'` (ternary), `'extends,?,:'` (conditional type), `'?.(,)'` |
| `type` | `'infix' \| 'prefix' \| 'suffix' \| 'delimited' \| 'ternary' \| 'implicit' \| 'explicit'` |
| `precedence`, `associativity` | Pratt binding power. **All overloads of a symbol must agree.** |
| `parsingModes` | Modes where the symbol is recognised (`['expressions']`, `['type']`, …). Required; registering throws if it is missing. |
| `tokenType` | Highlighting token type (`'operator'`, `'keyword'`, …) |
| `follow` | Regex that must follow the symbol, e.g. `/(?!\+)/` so `+` doesn't match `++` |
| `parameters[i].parsingMode` | Switches mode for that operand, e.g. the right side of `as` is parsed as a `type` |
| `commutative` | Registry adds a mirrored overload (params swapped) at registration time |
| `assignable` | Registry derives the compound operator `op=`. **`=` must be registered first**; `BaseExtension` registers it. |
| `shortCircuit` | `'whenTrue'` (`&&`) or `'whenFalse'` (`\|\|`): apply left operand's narrowing while inferring the right |
| `parse(ctx, ...operands)` | Build a custom AST node at parse time (instead of a `BinaryExpression`/`UnaryExpression`) |
| `replace(ctx, ...operands)` | Desugar during **type inference** (e.g. `=` → `AssignmentExpression`, `??` → ternary, string `+` → `ECMAScriptString.concat` call) |
| `narrow(leftT, rightT, leftKey, rightKey)` | Return a `NarrowType` describing what a true/false result implies (see 8.4) |
| `emit(ctx, value, expr, opts)` | Custom LLVM emission (used by implicit `<>` cast operators via `UnaryExpressionEmitPlugin`) |
| `appliesTo(previous)` | Extra parse-time gate (e.g. call `(…)` doesn't apply after a constant) |

Then register the array:

```ts
import { operatorPlugin } from '../shared/operator-registry.js';
plugins: [ operatorPlugin(...myOperators) ]
```

`operatorPlugin` returns an "option plugin". Its `initializeOptions(options)` calls `options.operators.registerAll(ops)`, and that happens when `loader.initializeOptions(...)` runs.

### 7.2 How the parser and type inference use the registry
- **Parser:** `operators.can_parse(cursor, mode)` returns the groups `{ token, follow, operators[] }`. They are sorted **longest token first**, so `===` is tried before `==`.
- **Type inference:** `operators.getAllForSymbol(sym)`, or the `overloads` the parser attached to the node, gives the candidates. `findOverload` then picks the best one using the operand types.

### 7.3 Current precedence table (higher binds tighter)
| Prec | Operators |
|---|---|
| 2 | `=` (right-assoc), compound `+=` etc. (copy `=`'s precedence), `=>`, ternary `?:` |
| 5 | `as`, `satisfies`, `is`, `instanceof`, `??`, `await` (prefix) |
| 10 | `\|\|` |
| 15 | `&&` |
| 20 | `\|` (bitwise, and union in type mode) |
| 30 | `&` (bitwise, and intersection in type mode) |
| 45 | `==`, `===`, `!=`, `!==`, `keyof` (type prefix) |
| 50 | `<`, `<=`, `>`, `>=`, `in`, `extends ? :` (type) |
| 60 | `+`, `-` |
| 70 | `*`, `/`, `%` |
| 90 | `!` (prefix) |
| 100 | call `(…)`, index `[…]`, `?.`, `throw` |

Where the declarations live:
- number: `src/compiler/plugins/ecmascript-base/number.operators.ts`
- u32 / u8 / i1: `u32.ts`, `u8.ts`, `i1.ts`, registered by the LLVM extension
- boolean: `boolean.ts`
- string: `string.operators.ts`
- comparisons / `keyof`: `_narrowing.ts`
- `as`, `??`, `?.`, `in`, `is`, `instanceof`, `=>`, `[,]` and others: inline in `src/extensions/typescript.ts`
- call: `src/parser/plugins/call-plugin.ts`
- ternary: `ternary-plugin.ts`
- union / intersection: `src/parser/plugins/type/*.ts`

---

## 8. Type system and type inference (phase `inferType`)

### 8.1 `Type<Kind>` (`_types.ts`)
`Kind` is the backend's native type. For LLVM it is `LLVMIRType`. The union of kinds is:

`primitive` (`number`, `string`, `boolean`, `void`, `undefined`, `null`, `never`, `unknown`, `any`, `bigint`, `regex`) · `literal` · `native` (wraps an LLVM type, e.g. `u32`) · `object` · `function` · `class` · `typeParam` · `generic` · `union` · `intersection` · `tuple` · `enum` · `typeRef` (unresolved reference, optional `base` / `typeArgs` / `modulePath`) · `conditional` · `infer` · `narrow` · `predicate`.

`BuiltInTypes` contains `string`, `number`, `u32`, `i32`, `u8`, `ptr`, `Exclude`, `Uint8Array`, `Math`, `true`/`false`, … Every entry is registered as a variable in the program scope at the start of `inferType`.

### 8.2 Type algebra (`_type-match.ts`, about 2000 lines)
Reuse these functions; don't reimplement them:
- `typesEqual(a, b)` and `isAssignableTo(src, target)`: structural, function parameters are contravariant.
- `findOverload(funcs, ...argTypes)`: filters by arity, scores each argument with `MatchScore` (`Incompatible=-1`, `Coercion=0`, `Subtype=1`, `Exact=2`), and breaks ties by preferring fewer type parameters.
- `substituteTypeParams`, `specializeClass`, `specializeFunction`, `specializeTypeRef`, `specializeGeneric`: these use **cycle-safe caches**. In a long-lived process (watch mode, language server), call `clearSpecializationCaches()`. If a fix seems to have no effect, suspect a stale cache before you suspect the fix.
- `unionOf`, `excludeFromUnion`, `pickFromUnion`, conditional-type evaluation including `infer`, and `formatType(t)` for error messages.
- `isImplicitlyConvertible` / `findCastOperator`: look up `implicit` operators with the symbol `'<>'` (user-defined conversions).

### 8.3 Context and plugins
`TypeInferenceContext` (created in `TypeInferenceAnalyzer.createContext`) extends `SemanticContext`. It provides:
- `getType(node)` / `setType(node, type)`: a `WeakMap` keyed by node identity. **If you replace a node, set the type on the new node.**
- `enterScope(node)` / `exitScope(node)`, `registerVariable({name, type, mutable, exported})`, `lookupVariable(name)`.
- `findOverload(locNode, funcs, ...argExprs)`, `resolveGeneric(fn, ...args)`, `modules`, `operators`, `functionStack` (used by `await` to check for an `async` function).

The per-node plugins are registered in `firstTimeInitialize` (override registry). They live in `src/compiler/semantic/plugins/type-inference/`: variable-declaration, function-declaration, block, return, call, **binary**, unary, ternary, assignment, spread, member, constant, class, enum, parameter, lambda, new, instantiate, for, **if**, type-expression, operator.

**What the binary-expression plugin does** (`binary.ts`; the pattern other plugins copy):
1. Infer the left operand.
2. If the operator has `shortCircuit`, apply the left operand's narrowing facts while inferring the right operand. When the right parameter's `parsingMode` is `type`, the right side is a type rather than an expression.
3. Pick the operator with `findOverload`, then resolve generics with `resolveGeneric`.
4. Insert implicit casts with `insertImplicitCast`. It wraps an operand in `UnaryExpression(op '<>')` carrying `overloads=[castOp]`.
5. Call `narrow` and combine its facts with the operands' facts.
6. If the operator has `replace`, return the **replacement node** with its type set. Otherwise call `setType(expression, returnType)`.

### 8.4 Narrowing (current design on this branch)
Narrowing information **travels inside the type**, as `{ kind:'narrow', of: <real type>, facts: NarrowingFact[] }`. A fact is `{ key, whenTrue, whenFalse }`. The helpers are in `_narrowing.ts`:
- `wrapNarrow(of, facts)` builds the wrapper, and returns `of` unchanged when there are no facts.
- `widen(t)` gets the real value type back.
- `factsOf(t)` gets the facts.
- `absenceFact`, `instanceOfFact`, `predicateFact` and `invertFacts` (for `!`) build facts.
- `applyFacts(ctx, node, facts, 'whenTrue'|'whenFalse')` opens a scope for `node` and re-registers each key with its narrowed type. **The caller must call `ctx.exitScope(node)` afterwards.**
- `narrowKeyOf(expr)` (`src/compiler/plugins/serialize/`) turns `x` into the key `"x"`.
- The `if` plugin applies `whenTrue` to the then-branch and `whenFalse` to the else-branch. When a guard clause always exits (the then-branch always terminates), it applies `whenFalse` to the code that follows.
- The old queue API, `addUpcomingFact` / `takeUpcomingFact`, still exists on the context but is being replaced. Use `NarrowType`.
- Not done yet: narrowing on member chains (`x.y.z`) and invalidating narrowing when a variable is reassigned.

---

## 9. LLVM backend

### 9.1 `llvm-lower` (`src/compiler/llvm/lowering.ts`)
An AST-to-AST rewrite. `LLVMGenericLoweringWalker` (precedence 0) visits every child node and replaces it with whatever the walk returns. More specific plugins have higher precedence. For example, `LLVMStdlibCStringLoweringPlugin` turns a string literal passed to `puts` into a raw C-string constant. `LLVMStringConcatLoweringPlugin` exists but is disabled.

### 9.2 `llvm-stdlib-usage`
Records which `std:*` functions are used, so that emit can declare them.

### 9.3 `llvm-string-usage` and the self-hosted runtime
If the program uses strings, this phase **adds imports at the top of the program** for `ECMAScriptString` (from `src/compiler/plugins/ecmascript-base/string.ts`) and `Uint8Array` (from `uint8array.ts`), aliased `#ECMAScriptString` and `#Uint8Array`. Those files are ordinary source files in this language (they use `u32`, `ptr`, `calloc`), and the compiler compiles them like any imported module. That is where root-level outputs such as `src_compiler_plugins_ecmascript-base_string.ll` come from.

The same TypeScript class is also used at compile time as a **marker value**: string `+` is replaced with a call whose `source` is `ConstantExpression(ECMAScriptString)`.

### 9.4 `llvmInferType` (`src/compiler/llvm/plugins/type-inference*`)
Converts each node's semantic `Type` (read from `executedPhases.inferType`) into a `{kind:'native', native: LLVMIRType}`, using `lowerSemanticType` / `getInferredLLVMType` in `type-inference/inferred-type.ts`. A class becomes `ptr` to `%class.<Name>`, and a native struct is also passed by pointer. Emit reads these types through `LLVMCodeGenContext.getType(expr)`, which returns the raw `LLVMIRType`.

### 9.5 `emit` (`src/compiler/llvm/codeGenerator.ts`, `codeGenContext.ts`, `plugins/**`)
- The output is **plain objects**, not text: `LLVMIRModule { functions, globals, … }` → `LLVMIRFunction { blocks }` → `LLVMIRBasicBlock { label, instructions }` → `LLVMIRInstruction` (`binop`, `icmp`, `fcmp`, `alloca`, `load`, `store`, `call`, `ret`, `br`, `condbr`, `phi`, `cast`, `gep`, `select`, `switch`, …). The types are in `src/llvm-adapter/llvm-ir-ast.ts`.
- A value is `{kind:'ssa', name, type}`, `{kind:'var', name, type}` (a global, `@name`), or a constant `{kind:'const-int'|'const-float'|'const-bool'|'const-string'|'const-null', …}`.
- An emit plugin extends `LLVMEmitPlugin`, implements `can_emit` (check `context.currentPhase === 'emit'` and the node shape), and implements `emit`. That method:
  - emits the children with `walker.emit(child, context, walker)`;
  - checks `isValue(result.output)`;
  - pushes instructions onto `context.currentBlock!.instructions`;
  - returns `context.pass({kind:'ssa', name, type})`.
- `LLVMCodeGenContext` helpers:
  - `nextSSA()` and `nextLabel(prefix)`;
  - `currentBlock` and `createFunction(name, retType, ...params)`;
  - `enterScope` / `exitScope` (entering a scope also selects or creates its basic block);
  - `getVariableSSA(name)` and `lookupVariable`;
  - `pushLoopLabels(break, continue)` for loops;
  - `mangleName`, `registerImportMapping` and `resolveName`;
  - `registerClassFields`;
  - `getType(expr)`.
- **Script mode** (`options.isScript`, default `true`): if the program has no function named `entryPoint` (`main`), the generator wraps the top-level code in `define i32 @main()` and adds `ret i32 0`.
- `resetSSA()` runs at the start of each program. The SSA counter is a module-level global (`src/llvm-adapter/ssa.ts`).

### 9.6 `llvm-serialize` (`src/llvm-adapter/serializer/`)
`LLVMNodeRenderEngine` dispatches each node to a render plugin, one per node kind (`RetRenderPlugin`, `CallRenderPlugin`, …), which mostly extend `BaseInstructionRenderPlugin('<kind>')`. `renderType` maps `u8/u16/u32/u64` → `i8/i16/i32/i64` and `cstring` → `i8*`. It renders typed pointers (`i8*`), not opaque `ptr`. If you add a new instruction kind, add **both** the type in `llvm-ir-ast.ts` and a render plugin registered in `createInstructionRenderPlugins()` (`src/extensions/llvm.ts`).

### 9.7 Native output (`cli.ts`)
The CLI writes `out.ll`, plus one `.ll` per imported module named after its relative path with `/` replaced by `_`. It then runs `llc -filetype=obj -mtriple=<arch>-apple-macos|…-linux-gnu|…-linux-musl` and links with `clang` (or `musl-gcc`, Linux only) into `-o` (default `a.out`) **in the current directory**. With `-t web`, it writes a `.wat` file and tries `wat2wasm`.

---

## 10. Extensions (plugin bundles)

An extension looks like `{ metadata: { name, version, … }, phases?: [...], plugins: [...] }`. It is registered with `loader.registerExtension(ext)`; registering the same `metadata.name` twice is ignored.

| Extension | File | Provides |
|---|---|---|
| `base` | `src/extensions/base.ts` | Int literals, `"…"` strings, identifiers, `( )`, `ProgramWalkerPlugin`, `StatementDeclarationPlugin`, generic Infix/Prefix/Suffix plugins, the `=` operator |
| `math` | `math.ts` | number operators (`+ - * / % & \|` comparisons) |
| `logic` | `logic.ts` | `if`, `while`, `do-while`, `for` (classic/for-in/for-of), `switch`, `break`, `continue` |
| `core-statements` | `core-statements.ts` | `let/const/var`, `function`, `return`, `{ }` blocks, expression statements (catch-all) |
| `typescript` | `typescript.ts` | `'…'` and `` `…${}` `` strings, member access, calls, `new`, lambdas, ternary, comments, classes/interfaces/type aliases/enums/import/export, type-position parsing, string & boolean operators, `as`/`??`/`?.`/`in`/`is`/`instanceof`/`satisfies`/`await`/`throw`/`=>`/`keyof`/`infer`, typeof/void/delete, **`ImportResolverAnalyzer` and semantic `TypeInferenceAnalyzer`** |
| `llvm` | `llvm.ts` (`createLLVMExtension(preset)`) | Phase list, all LLVM roots, emit plugins (filtered by preset via `withPresets`), u32/u8/i1 operators, render plugins |
| `native-class` | `native-class.ts` | Opt-in, not in any preset. `native class Vec { x: u32 }` becomes a fixed-layout LLVM struct. A good small example of adding a feature without touching the core: a modifier registered via `parser.registerScopedModifier`, plus its own inferType / llvmInferType / emit plugins |

Presets: `minimal` = Base. `basic` = Base, Math, CoreStatements. `full` = Base, Math, Logic, CoreStatements, TypeScript. Any preset other than `none` adds LLVM when the target is an LLVM target.

The `compiler/<name>` paths in `compiler.config.json` resolve through the `exports` map in `package.json` to `dist/extensions/<name>.js`. When `ExtensionLoader.loadExtension` imports a module, it uses the `default` export, else `extension`, else the first exported value that looks like an extension.

---

## 11. How-to recipes

### 11.1 Add a binary operator (example: `**`)
1. Write the declaration, either in an existing operators array (for example in `number.operators.ts`) or in a new file:
   ```ts
   { kind:'function', operator:'**', type:'infix', tokenType:'operator',
     precedence: 80, associativity:'right', parsingModes:['expressions'],
     parameters:[{name:'left', type:numberType},{name:'right', type:numberType}],
     returnType:numberType, follow: /(?!\*)/ }
   ```
   Make sure the shorter `*` cannot steal the match. Tokens are tried longest-first, but `*` may also need its own `follow`.
2. Register it with `operatorPlugin(...)` in an extension's `plugins`.
3. Make code generation work. Either:
   - extend `BinaryExpressionEmitPlugin.getBinaryOp` (`src/compiler/llvm/plugins/expressions/binary-emit.ts`); or
   - give the operator a `replace` hook that desugars it into existing nodes, for example a call to a runtime function.
4. Add a test (section 12). Build, then run that one test file.

### 11.2 Add a statement (example: `loop { … }`)
1. Create `src/compiler/plugins/statements/loop-statement.ts`, implementing `ParserWalkerPlugin<Located & LoopStatement>`:
   - `initializeParser(parser)`: `loopToken.registerKeyword(parser)`;
   - `can_parse`: `context.currentMode === 'statements' && loopToken.can_parse(source, /\s|\{/)`;
   - `parse`: consume the keyword, then `parser.parseStatement(source, context, 1)` for the body, then return `context.pass({ statementKind:'loop', body, loc:{start, end: source.getPosition()} })`;
   - `can_walk` / `walk`: recurse into `body` with `composer.walk(...)` and `augmentResults`.
2. Add the interface to `src/parser/statements/index.ts`.
3. Add type inference only if you need more than the generic walk: an `extendWalker('inferType', …)` plugin. Register it either in an extension or in `TypeInferenceAnalyzer.firstTimeInitialize`.
4. Add an emit plugin (`LLVMEmitPlugin`) modelled on `while-emit.ts` (blocks, labels, `pushLoopLabels`). Register it in `createEmitPlugins` in `src/extensions/llvm.ts` with `withPresets(..., PRESET_FULL)`.
5. Register the parser plugin in the right extension (`logic.ts` for control flow).

### 11.3 Add a new phase
1. Add the name to `PhaseName` (`src/pipeline/types.ts`).
2. Write a root that extends `PhaseHolder`, with `phaseRoot`, `can_<phase>` / `<phase>` for `program`, and optionally `createContext` and `firstTimeInitialize` (to register override plugins).
3. Put `{ name, enabled: true }` at the right position in an extension's `phases` list, and add the root to its `plugins`.
4. To read earlier results, use `context.executedPhases.<previousPhase>`.

### 11.4 Add a built-in global / type
Add an entry to `BuiltInTypes` (`_types.ts`). For a C function, add it to `StandardLibraries['std:libc']` (`stdlib-handler.ts`) and, if useful, to `src/stdlib/libc.d.ts`.

---

## 12. Testing

- Test files are `src/test/*.test.ts`, and they run from `dist/test/*.test.js`.
- **Recommended pattern, end to end through the CLI:** see `src/test/ecmascript-string-cstring.test.ts`.
  1. Write a temporary `.tsn` file **inside the repository**, so that relative `../src/...` imports and `compiler.config.json` resolve.
  2. `spawnSync(process.execPath, ['dist/cli.js', file, '-o', out], { cwd: repoRoot })`.
  3. Assert on the `.ll` text with regexes.
  4. Remove the temporary directories in `finally`.
- **In-process pattern:** build an `ExtensionLoader`, register the extensions, create a `Compiler({ loader, ... })`, register a `new Parser(compiler.options)`, call `loader.initializeOptions(compiler.options)`, then `compileToLLVM(compiler, source)` (`src/shared/compile-to-llvm.ts`). `src/test/pipeline-runner.test.ts`, `precedence.test.ts` and `native-class.test.ts` show current versions.
- ⚠️ `src/test/e2e-compiler.test.ts` starts with `// @ts-nocheck` and uses removed APIs such as `InfixOperatorPlugin`. Do not copy it.
- `src/test/turtle/` builds a whole toy language ("turtle graphics": `forward 10`, `repeat`) out of statement plugins. It is a good reference for writing a statement plugin.
- The pipeline prints `starting phase <name> on <file>` for every phase (`runner.ts`). That output is noise, not an error.

---

## 13. State of the code on 2026-11-12 (branch `move-narrowing-to-types`)

- The working tree has many uncommitted changes, and there is new untracked work: `src/compiler/llvm/plugins/operators/`, `_implicit-casts.ts`, `number.operators.ts`, `uint8array.ts`, `as-operator-emit.ts`.
- **`pnpm build` is clean** (0 errors), and **`examples/hello-world.tsn` compiles, links and runs** (`node dist/cli.js examples/hello-world.tsn -r` prints `Hello world`). It goes through the real `ECMAScriptString` runtime, without the C-string lowering shortcut.
- The test run shows **157 passed, 69 failed of 226**. More tests run than before because files that used to crash at import now load. No test that passed before is failing now. The remaining failures were already there:
  - many suites (`precedence`, `power-operator`, `class`, `for-loop-enhanced`, string integration) build a `Parser`/`Compiler` without an `OperatorRegistry` or without calling `loader.initializeOptions`. This shows up as `Cannot read properties of undefined (reading 'initializeParser')`, or as operators never parsing. Fix the test setup, not the compiler;
  - the string integration tests still expect the removed `__ecmascript_string_literal` helper (literals are now built inline as `ECMAScriptString` objects);
  - `ecmascript-string-cstring.test` expects `calloc(i32, i32)`, while the cstring conversion calls `calloc(i64, i64)` (`size_t`). The libc table in `stdlib-handler.ts` still declares the `i32` version. The two must be reconciled;
  - `Invalid typed array length` in the string ECMA-262 tests; `context.enterMode is not a function` in forced-parser dispatch; delimited look-ahead; tagged templates; two native-class tests; dynamic-import resolution.
- Known backend limits found while doing this: class getters/setters (`get length()`) are not emitted, so runtime code reads fields directly; object literals with methods are not emitted (`Math` in `number.ts` is a class with static methods); `for…in` emission is still a placeholder.
- When you get a task, first run `pnpm build`, then the relevant test file. Report the current pass/fail state and don't assume it.
- Known open design items:
  - narrowing on member chains, and invalidating narrowing on reassignment;
  - `.tsn` is not tried by import resolution;
  - the ownership, lifetime and borrow phases are written but disabled;
  - the `web` target only serializes the LLVM module and calls `wat2wasm` on it; there is no real WAT generator.

---

## 13b. Two kinds of class (decided 2026-11-13)

- **`native class Foo`** (or any class in a file starting with the directive `'use native';`): fixed LLVM struct,
  base fields as prefix, vtable dispatch, accessors compiled as methods, static properties as globals, generics
  erased to `i8*` slots. Code: `semantic/.../class.ts` (`ClassType.native = true`), `llvm/plugins/statements/class-declaration-emit.ts`,
  `statements/vtable.ts`, `erasure.ts`. The runtime (`ecmascript-base/*.ts|*.tsn`: string, Uint8Array, Map/Set, JSObject,
  number) is native.
- **plain `class Foo`**: ECMAScript semantics. Instance = `JSObject` (js-object.tsn) with a prototype chain; methods live on
  `Foo.__proto()`, statics on `Foo.__ctor()`; member access is a run-time lookup. Code: `statements/plain-class.ts`
  and the `plain*` branches in member-emit / call-emit / binary-emit / instantiate-emit. `ClassType.native === false`.
- Never mix them: a plain class's instances are never read through a struct layout. See SELF_HOST_PLAN.md for details and gaps.

## 14. Glossary

- **Phase**: one pass of the pipeline, identified by a `PhaseName`.
- **Plugin**: an object with `can_<phase>` and `<phase>` methods, and/or `can_walk` and `walk`.
- **Root / composer / walker**: the single plugin with `phaseRoot = <phase>`. It dispatches nodes to the other plugins and is passed to every handler for recursion.
- **Override registry**: plugins a root registers itself. They are checked before the loader's plugins.
- **Extension**: a named bundle of plugins, optionally with a phase list.
- **Operator**: a data declaration (function type plus parse metadata) stored in `OperatorRegistry`. It is not a class.
- **Mode**: the parser's current context (`expressions`, `statements`, `type`, …). Plugins gate on it.
- **Located**: a node with `loc: { start, end }` (`SourcePosition` = line, column, offset, source).
- **`statementKind` / `type`**: the discriminator on statements (`'if'`, `'program'`, …) and on expressions (`ExpressionType`: `'binary'`, `'call'`, `'member'`, `'param'` = identifier, `'const'` = literal, …).
- **NarrowType**: a type wrapper that carries narrowing facts for `true`/`false` outcomes.
- **Script mode**: top-level code is wrapped in a generated `main` function.
