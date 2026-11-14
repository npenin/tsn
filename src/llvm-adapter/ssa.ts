let id = 1;

export function nextSSA(): string
{
    return (id++).toString();
}

export function resetSSA(): void
{
    id = 1;
}

/** the next number to be handed out (to restore it after a nested compilation resets the counter) */
export function currentSSA(): number
{
    return id;
}

export function restoreSSA(value: number): void
{
    id = value;
}
