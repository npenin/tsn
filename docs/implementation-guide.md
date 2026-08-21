# Implementation Guide: Multi-File Compilation

This guide shows how to build the remaining pieces to make multi-file TypeScript compilation work end-to-end in your LLVM compiler.

## Quick Start

### 1. What We've Already Done ✓

- **ImportDeclarationPlugin**: Parses `import { ... } from '...'` statements
- **External Declaration System**: Emits `declare` statements in LLVM IR
- **Symbol Registration**: Tracks external symbols in semantic context

### 2. What's Left to Build

#### Option A: Simple Approach (Start Here)
- [ ] ModuleResolver - Resolve import paths
- [ ] CLI integration - Compile multiple files
- [ ] Manual linking - Use `llvm-link` tool

#### Option B: Full Approach (Production Ready)
- [ ] Type metadata system - Export/import type info
- [ ] Build orchestrator - Handle dependencies
- [ ] Caching system - Avoid recompilation

## 1. Module Resolver

Resolve import paths to file locations.

```typescript
// src/compiler/module-resolver.ts
import * as path from 'path';
import * as fs from 'fs';

export class ModuleResolver {
    /**
     * Resolve an import path relative to a source file
     * 
     * @param importPath - The import path from code ('react', './utils', '../foo.ts')
     * @param fromFile   - The file doing the importing ('/src/main.ts')
     * @returns Absolute path to the resolved module
     */
    resolve(importPath: string, fromFile: string): string {
        // Relative imports: './math' or '../utils'
        if (importPath.startsWith('./') || importPath.startsWith('../')) {
            const basePath = path.dirname(fromFile);
            const resolved = path.resolve(basePath, importPath);
            
            // Try with extensions
            for (const ext of ['.ts', '.js', '.tsx', '.jsx']) {
                if (fs.existsSync(resolved + ext)) {
                    return resolved + ext;
                }
            }
            
            // Try directory with index file
            if (fs.existsSync(resolved + '/index.ts')) {
                return resolved + '/index.ts';
            }
            
            return resolved + '.ts'; // Default
        }
        
        // Absolute paths
        if (importPath.startsWith('/')) {
            return importPath;
        }
        
        // Node modules: 'lodash', '@babel/core'
        // Skip for now - focus on local files first
        throw new Error(`Cannot resolve node module imports yet: ${importPath}`);
    }
    
    /**
     * Check if an import has been resolved
     */
    exists(resolvedPath: string): boolean {
        return fs.existsSync(resolvedPath);
    }
}

// Usage
const resolver = new ModuleResolver();
const resolved = resolver.resolve('./math', '/project/src/main.ts');
// Result: /project/src/math.ts
```

## 2. Dependency Graph Builder

Track which files import which.

```typescript
// src/compiler/dependency-graph.ts
import type { BlockStatement } from './types.js';
import type { ImportDeclaration } from './plugins/statements/import-declaration.js';

export interface DependencyGraph {
    [filePath: string]: string[]; // File -> list of files it imports
}

export function buildDependencyGraph(
    parsedFiles: Map<string, BlockStatement>,
    resolver: ModuleResolver,
    fromFile: string
): DependencyGraph {
    const graph: DependencyGraph = {};
    
    for (const [file, ast] of parsedFiles.entries()) {
        graph[file] = [];
        
        // Find all import statements
        for (const statement of ast.statements) {
            if (statement.statementKind === 'import-declaration') {
                const importDecl = statement as ImportDeclaration;
                try {
                    const resolved = resolver.resolve(importDecl.from, file);
                    graph[file]!.push(resolved);
                } catch (e) {
                    console.error(`Failed to resolve ${importDecl.from} in ${file}`);
                }
            }
        }
    }
    
    return graph;
}

/**
 * Check for circular dependencies
 */
export function detectCycles(graph: DependencyGraph): string[][] {
    const cycles: string[][] = [];
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    
    function visit(node: string, path: string[]) {
        visited.add(node);
        recursionStack.add(node);
        path.push(node);
        
        for (const neighbor of graph[node] || []) {
            if (!visited.has(neighbor)) {
                visit(neighbor, [...path]);
            } else if (recursionStack.has(neighbor)) {
                // Found a cycle
                const cycleStart = path.indexOf(neighbor);
                cycles.push(path.slice(cycleStart));
            }
        }
        
        recursionStack.delete(node);
    }
    
    for (const node of Object.keys(graph)) {
        if (!visited.has(node)) {
            visit(node, []);
        }
    }
    
    return cycles;
}

/**
 * Topological sort - compile in dependency order
 */
export function topologicalSort(graph: DependencyGraph): string[] {
    const visited = new Set<string>();
    const sorted: string[] = [];
    
    function visit(node: string) {
        if (visited.has(node)) return;
        visited.add(node);
        
        for (const neighbor of graph[node] || []) {
            visit(neighbor);
        }
        
        sorted.push(node);
    }
    
    for (const node of Object.keys(graph)) {
        visit(node);
    }
    
    return sorted;
}
```

## 3. CLI Integration

Update the CLI to compile multiple files.

```typescript
// Extend main.ts to handle multiple files

import { ModuleResolver } from './compiler/module-resolver.js';
import { 
    buildDependencyGraph, 
    detectCycles, 
    topologicalSort 
} from './compiler/dependency-graph.js';

const args = process.argv.slice(2);

// Accept multiple input files
const inputFiles = args.filter(arg => !arg.startsWith('-') && arg.endsWith('.ts'));

if (inputFiles.length === 0) {
    console.error('No input files specified');
    process.exit(1);
}

const resolver = new ModuleResolver();

// Parse all files
const parsed = new Map<string, BlockStatement>();
for (const file of inputFiles) {
    const source = fs.readFileSync(file, 'utf-8');
    const cursor = new StringCursor(source);
    const ast = compiler.parseProgram(cursor);
    parsed.set(file, ast);
}

// Build dependency graph
const graph = buildDependencyGraph(parsed, resolver, inputFiles[0]!);

// Check for cycles
const cycles = detectCycles(graph);
if (cycles.length > 0) {
    console.error('Circular dependencies detected:');
    for (const cycle of cycles) {
        console.error('  ' + cycle.join(' → '));
    }
    process.exit(1);
}

// Compile in topological order
const sortedFiles = topologicalSort(graph);
const compiledModules = new Map<string, IRModule>();

for (const file of sortedFiles) {
    const ast = parsed.get(file)!;
    
    // Compile the file
    const result = compiler.compileProgram(ast);
    if (!result.success) {
        console.error(`Failed to compile ${file}`);
        process.exit(1);
    }
    
    compiledModules.set(file, result.module);
    console.log(`Compiled: ${file}`);
}

// Link all modules
const mainFile = inputFiles[0]!;
const mainModule = compiledModules.get(mainFile)!;

// Collect all IR code
let linkedIR = '';
for (const module of compiledModules.values()) {
    linkedIR += module.toString() + '\n';
}

// Write combined IR
const outputFile = args.find(arg => arg === '-o')
    ? args[args.indexOf('-o') + 1]!
    : 'output.ll';

fs.writeFileSync(outputFile, linkedIR);
console.log(`Linked: ${outputFile}`);
```

## 4. Type Metadata System (Advanced)

For proper type checking across files, generate metadata.

```typescript
// src/compiler/metadata/type-metadata.ts

export interface FunctionMetadata {
    name: string;
    parameters: { name: string; type: string }[];
    returnType: string;
    isExport: boolean;
}

export interface ModuleMetadata {
    file: string;
    exports: FunctionMetadata[];
}

/**
 * Extract metadata from compiled IR
 */
export function extractMetadata(ir: IRModule, filePath: string): ModuleMetadata {
    const metadata: ModuleMetadata = {
        file: filePath,
        exports: []
    };
    
    for (const func of ir.functions) {
        metadata.exports.push({
            name: func.name,
            parameters: func.parameters.map((p, i) => ({
                name: `arg${i}`,
                type: p
            })),
            returnType: func.returnType,
            isExport: !func.name.startsWith('_')
        });
    }
    
    return metadata;
}

/**
 * Generate .d.ll file (like TypeScript's .d.ts)
 */
export function generateDeclarationFile(metadata: ModuleMetadata): string {
    let output = `; Type declarations for ${metadata.file}\n\n`;
    
    for (const func of metadata.exports) {
        const params = func.parameters.map(p => p.type).join(', ');
        output += `declare ${func.returnType} @${func.name}(${params})\n`;
    }
    
    return output;
}
```

## 5. Full Workflow Example

```typescript
// Compile multiple files with proper dependency handling

async function compileProject(entryPoint: string) {
    const compiler = new Compiler({ target: CompilationTarget.LLVM_IR });
    const resolver = new ModuleResolver();
    
    // 1. Discover files (recursive import resolution)
    const discovered = new Set<string>();
    const toProcess = [entryPoint];
    const parsed = new Map<string, BlockStatement>();
    
    while (toProcess.length > 0) {
        const file = toProcess.pop()!;
        if (discovered.has(file)) continue;
        discovered.add(file);
        
        const source = fs.readFileSync(file, 'utf-8');
        const cursor = new StringCursor(source);
        const ast = compiler.parseProgram(cursor);
        parsed.set(file, ast);
        
        // Find imports
        for (const stmt of ast.statements) {
            if (stmt.statementKind === 'import-declaration') {
                const importDecl = stmt as ImportDeclaration;
                const resolved = resolver.resolve(importDecl.from, file);
                if (!discovered.has(resolved)) {
                    toProcess.push(resolved);
                }
            }
        }
    }
    
    // 2. Check for cycles
    const graph = buildDependencyGraph(parsed, resolver, entryPoint);
    const cycles = detectCycles(graph);
    if (cycles.length > 0) {
        throw new Error(`Circular dependencies: ${cycles.map(c => c.join(' → ')).join(', ')}`);
    }
    
    // 3. Compile in order
    const sortedFiles = topologicalSort(graph);
    const modules = new Map<string, IRModule>();
    
    for (const file of sortedFiles) {
        const ast = parsed.get(file)!;
        const result = compiler.compileProgram(ast);
        modules.set(file, result.module);
        
        // Generate metadata
        const metadata = extractMetadata(result.module, file);
        const declFile = file.replace(/\.ts$/, '.d.ll');
        fs.writeFileSync(declFile, generateDeclarationFile(metadata));
    }
    
    // 4. Link
    let linked = '';
    for (const module of modules.values()) {
        linked += module.toString() + '\n';
    }
    
    return linked;
}

// Usage
const ir = await compileProject('src/main.ts');
fs.writeFileSync('output.ll', ir);
```

## Testing Your Implementation

Create a test to verify multi-file compilation works:

```typescript
// Add to src/test/multi-file-compilation.test.ts

import assert from 'assert';
import { Compiler } from '../compiler/compiler.js';
import { ModuleResolver } from '../compiler/module-resolver.js';
import { buildDependencyGraph, topologicalSort } from '../compiler/dependency-graph.js';

describe('Multi-File Compilation', () => {
    it('should resolve relative imports', () => {
        const resolver = new ModuleResolver();
        const resolved = resolver.resolve('./math', '/project/src/main.ts');
        assert(resolved.endsWith('math.ts'));
    });
    
    it('should detect circular dependencies', () => {
        const graph = {
            'a.ts': ['b.ts'],
            'b.ts': ['c.ts'],
            'c.ts': ['a.ts']  // Cycle!
        };
        const cycles = detectCycles(graph);
        assert(cycles.length > 0);
    });
    
    it('should sort files in dependency order', () => {
        const graph = {
            'main.ts': ['math.ts', 'utils.ts'],
            'math.ts': ['utils.ts'],
            'utils.ts': []
        };
        const sorted = topologicalSort(graph);
        const mathIdx = sorted.indexOf('math.ts');
        const utilsIdx = sorted.indexOf('utils.ts');
        assert(utilsIdx < mathIdx, 'utils should come before math');
    });
    
    it('should compile multiple files', () => {
        const compiler = new Compiler({ target: CompilationTarget.LLVM_IR });
        
        // Compile math.ts
        const mathResult = compiler.compile('export function add(a: i32, b: i32): i32 { return a + b; }');
        assert(mathResult.success);
        assert(mathResult.ir.includes('define i32 @add'));
        
        // Compile main.ts
        const mainResult = compiler.compile('import { add } from "./math"; function main() { add(1, 2); }');
        assert(mainResult.success);
        assert(mainResult.ir.includes('declare i32 @add'));
        assert(mainResult.ir.includes('call i32 @add'));
    });
});
```

## Next: Build System Integration

Once multi-file compilation works, consider:

- **Package Manager**: Manage dependencies in `compiler.json`
- **Caching**: Store compiled `.ll` files to avoid recompilation
- **Watch Mode**: Recompile only changed files
- **Parallel Compilation**: Compile independent files in parallel
- **Testing Framework**: Unit tests for each module

## References

- Module resolution: See [examples/](../examples/)
- Architecture: See [docs/architecture-multi-file.md](./architecture-multi-file.md)
- API docs: See generated TypeScript declarations
