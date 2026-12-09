export type ExtensionPreset = 'none' | 'minimal' | 'basic' | 'full';

/** a plugin and the presets it belongs to (a record next to the plugin: nothing is written onto the plugin object) */
export type PresetEntry<T> = {
    plugin: T;
    presets: ExtensionPreset[] | undefined;
};

export function withPresets<T>(plugin: T, presets: ExtensionPreset[]): PresetEntry<T>
{
    return { plugin, presets };
}
