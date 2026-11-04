// server.ts
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import
{
    createConnection, ProposedFeatures, TextDocuments, TextDocumentSyncKind,
    SemanticTokensBuilder, DiagnosticSeverity, type Diagnostic
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { type LanguageService, type AnalysisResult, TokenType, type Modifier } from 'compiler/language-service';

const LEGEND: (keyof typeof TokenType)[] = Object.keys(TokenType).filter((k): k is keyof typeof TokenType => Number.isNaN(Number(k)));
const LEGEND_MODIFIERS: Modifier[] = ['declaration', 'abstract', 'async', 'defaultLibrary', 'definition', 'deprecated', 'documentation', 'modification', 'readonly', 'static'];

const MODIFIER_BITS = new Map(LEGEND_MODIFIERS.map((m, i) => [m as string, 1 << i] as const));
const modifierMask = (mods?: string[]) =>
    (mods ?? []).reduce((mask, m) => mask | (MODIFIER_BITS.get(m) ?? 0), 0);

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
const cache = new Map<string, { version: number; result: AnalysisResult }>();
let service: LanguageService | undefined;
let root = '';

async function loadService(): Promise<LanguageService | undefined>
{
    const configPath = path.join(root, 'compiler.config.json');
    try
    {
        const req = createRequire(path.join(root, 'package.json'));
        const entry = pathToFileURL(req.resolve('compiler/language-service')).href;      // the workspace's compiler
        const mod = await import(entry);
        return await mod.createLanguageService(configPath);
    } catch (e)
    {
        connection.window.showErrorMessage(`Compiler language service failed to load: ${e}`);
        return undefined;
    }
}

connection.onInitialize(params =>
{
    root = params.workspaceFolders?.[0] ? fileURLToPath(params.workspaceFolders[0].uri) : process.cwd();
    return {
        capabilities: {
            textDocumentSync: TextDocumentSyncKind.Incremental,
            semanticTokensProvider: { legend: { tokenTypes: LEGEND, tokenModifiers: LEGEND_MODIFIERS }, full: true },
            // hoverProvider, definitionProvider, completionProvider: added as the service grows
        },
    };
});

connection.onInitialized(async () =>
{
    service = await loadService();
    if (!service) return;
    connection.sendNotification('compiler/languageDescription', service.describe());
    documents.all().forEach(analyze);
});

// async function offerTypeScriptTakeover()
// {
//     const files = vscode.workspace.getConfiguration('files');
//     const current = files.get<Record<string, string>>('associations') ?? {};
//     if (current['*.ts'] === 'compiler') return;

//     const pick = await vscode.window.showInformationMessage(
//         'Use the Compiler language server for .ts files in this workspace?', 'Yes', 'No');
//     if (pick !== 'Yes') return;

//     await files.update('associations',
//         { ...current, '*.ts': 'compiler', '*.d.ts': 'typescript' },
//         vscode.ConfigurationTarget.Workspace);
// }

async function analyze(doc: TextDocument): Promise<AnalysisResult | undefined>
{
    const hit = cache.get(doc.uri);
    if (hit?.version === doc.version) return hit.result;
    if (!service) return undefined;

    let result: AnalysisResult;
    try
    {
        result = await service.analyze(fileURLToPath(doc.uri), doc.getText());
    } catch (e)
    {
        result = { diagnostics: [], tokens: [] };
        connection.console.error(String(e));
    }
    // The parser may bail out on the first syntax error: fall back to lexical tokens
    // if (result.tokens.length === 0)
    //     result.tokens = lexicalTokens(service.describe(), doc.getText());

    cache.set(doc.uri, { version: doc.version, result });
    return result;
}

const timers = new Map<string, NodeJS.Timeout>();
documents.onDidChangeContent(({ document }) =>
{
    clearTimeout(timers.get(document.uri));
    timers.set(document.uri, setTimeout(async () =>
    {
        const result = await analyze(document);
        if (!result) return;
        const diagnostics: Diagnostic[] = result.diagnostics.map(d => ({
            range: {
                start: document.positionAt(d.start),
                end: document.positionAt(d.end)
            },
            message: d.message,
            source: 'compiler',
            severity: { error: DiagnosticSeverity.Error, warning: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information }[d.severity],
        }));
        connection.sendDiagnostics({ uri: document.uri, diagnostics });
        connection.languages.semanticTokens.refresh();
    }, 150));
});
documents.onDidClose(e => { cache.delete(e.document.uri); connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] }); });
connection.languages.semanticTokens.on(async params =>
{
    const doc = documents.get(params.textDocument.uri);
    const builder = new SemanticTokensBuilder();
    const result = doc && await analyze(doc);
    if (!doc || !result) return builder.build();

    // Stable sort: on equal starts, the token emitted later wins
    const tokens = result.tokens
        .map((t, i) => ({ t, i }))
        .sort((a, b) => a.t.start - b.t.start || b.i - a.i)
        .map(x => x.t);

    let last = 0;
    for (const t of tokens)
    {
        if (t.start < last) continue;                       // drop overlaps
        const type = LEGEND.indexOf(t.type);
        if (type < 0) continue;                             // unknown type: skip instead of sending -1
        last = t.end;
        const mask = modifierMask(t.modifiers ?? []);

        let s = doc.positionAt(t.start);
        const e = doc.positionAt(t.end);
        for (; s.line < e.line; s = { line: s.line + 1, character: 0 })
        {   // split multi-line spans, one token per line
            const length = doc
                .getText({ start: s, end: { line: s.line + 1, character: 0 } })
                .replace(/\r?\n$/, '').length;
            if (length > 0)
                builder.push(s.line, s.character, length, type, mask);
        }
        if (e.character > s.character)
            builder.push(s.line, s.character, e.character - s.character, type, mask);
    }
    return builder.build();
});

documents.listen(connection);
connection.listen();