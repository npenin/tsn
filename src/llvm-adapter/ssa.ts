let id = 1;

export function nextSSA(): string
{
    return (id++).toString();
}

export function resetSSA(): void
{
    id = 1;
}
