
export enum SemanticPhase
{
    /** Import resolution and multi-file compilation */
    ImportResolution = 'import-resolution',
    /** Type inference and checking */
    TypeChecking = 'type-checking',
    /** Ownership and borrowing analysis */
    Ownership = 'ownership',
    /** Lifetime analysis */
    Lifetime = 'lifetime',
    /** Linting and style */
    Lint = 'lint',
    /** Custom analysis */
    Custom = 'custom'
}
