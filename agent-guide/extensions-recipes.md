# Extensions, recipes, testing

Part of the `compiler` agent guide. Start from `AGENTS.md` (the rules and commands); section numbers below are the ones used across the guide.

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
| `llvm` | `llvm.ts` (`createLLVMExtension(preset)`) | Phase list, all LLVM roots, emit plugins (filtered by preset via `withPresets`), u32/u8/i1 operators, render plugins, and ownership (`ownershipPlugins`: `owned`, `copy`, `move`, `borrow`, `clone`, `drop`) |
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
