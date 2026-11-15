/**
 * Runtime classes are configuration, not compiler knowledge: the extension that provides the language runtime
 * says which class implements what (`Array`, ...) and which module defines it. The backend only asks this registry.
 */

const runtimeModules = new Map<string, string>();

/** The module (absolute path of its source) that defines the functions named `<className>.*` */
export function registerRuntimeModule(className: string, modulePath: string): void
{
    runtimeModules.set(className, modulePath);
}

export function runtimeModulePath(className: string): string | undefined
{
    return runtimeModules.get(className);
}

let arrayClass = 'ECMAScriptArray';

/** The class (a runtime module registered with `registerRuntimeModule`) that is the object behind every `T[]` */
export function configureArrayClass(className: string): void
{
    arrayClass = className;
}

export function arrayClassName(): string
{
    return arrayClass;
}

/** Name of the LLVM struct of the array class */
export function arrayStructName(): string
{
    return `class.${arrayClass}`;
}
