export type ExtensionPreset = 'none' | 'minimal' | 'basic' | 'full';

export type PresetTaggedPlugin = {
    presets?: ExtensionPreset[];
};

export function withPresets<T extends object>(plugin: T, presets: ExtensionPreset[]): T & PresetTaggedPlugin
{
    return Object.assign(plugin, { presets });
}
