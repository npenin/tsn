import path from 'node:path';
import fs from 'node:fs/promises';
import
{
    CompilationTarget,
    Compiler,
    ExtensionLoader,
    Parser,
    type PipelineDiagnostic,
    type SourceSpan
} from 'compiler';
import { Diagnostic, DiagnosticSeverity, Range } from 'vscode-languageserver/node';

export interface LocatedDiagnostic
{
    file: string;
    diagnostic: Diagnostic;
}

export class CompilerAnalyzer
{
    constructor(private readonly workspaceRoot: string)
    {
    }

    private async buildLoader(): Promise<ExtensionLoader<any>>
    {
        const loader = new ExtensionLoader<any>(this.workspaceRoot);

        const configPath = path.join(this.workspaceRoot, 'compiler.config.json');
        try
        {
            await fs.access(configPath);
        }
        catch
        {
            return loader;
        }

        const results = await loader.loadFromConfig(configPath);
        for (const result of results)
        {
            if (!result.success)
                console.error(`[compiler-lsp] ${result.error}`);
        }

        return loader;
    }

    async analyze(text: string, filePath: string): Promise<LocatedDiagnostic[]>
    {
        const loader = await this.buildLoader();

        const compiler = new Compiler({
            ...loader.options,
            target: CompilationTarget.LLVM_IR,
            debug: false,
            source: filePath,
        });

        compiler.options.loader.initializeOptions(compiler.options);
        const parser = new Parser(compiler.options);
        loader.registerPlugin(parser);

        const result = compiler.compile(text, filePath);
        return toLocatedDiagnostics(result.diagnostics, filePath);
    }
}

export function toLocatedDiagnostics(diagnostics: PipelineDiagnostic[], rootPath: string): LocatedDiagnostic[]
{
    const located: LocatedDiagnostic[] = [];

    for (const d of diagnostics)
    {
        located.push({
            file: d.span?.source ?? rootPath,
            diagnostic: {
                range: d.span ? toRange(d.span) : Range.create(0, 0, 0, 0),
                message: d.message,
                severity: d.level === 'error'
                    ? DiagnosticSeverity.Error
                    : d.level === 'warning'
                        ? DiagnosticSeverity.Warning
                        : DiagnosticSeverity.Information,
                source: 'compiler',
                ...(d.code !== undefined ? { code: d.code } : {}),
            },
        });
    }

    return located;
}

export function toRange(span: SourceSpan): Range
{
    const startLine = Math.max(0, span.start.line - 1);
    const startChar = Math.max(0, span.start.column);
    const endLine = span.end ? Math.max(startLine, span.end.line - 1) : startLine;
    let endChar = span.end ? Math.max(0, span.end.column) : startChar;

    if (endLine === startLine && endChar < startChar)
        endChar = startChar;

    return Range.create(startLine, startChar, endLine, endChar);
}
