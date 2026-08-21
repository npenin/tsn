export type PluginType = 'parser' | 'emit' | 'walker' | 'semantic' | 'codegen' | 'llvm';

export interface Plugin
{
    readonly pluginTypes: readonly PluginType[];
}