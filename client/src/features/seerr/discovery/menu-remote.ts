// A TV remote's ways through a grouped menu (the Filters) beyond a list's plain Up and Down, used by the menu's key
// handler (menu.ts). Upstream keeps them inside that handler in discovery-menu.js.

/** On a TV, the row of controls side by side (From and To, a saved filter's name and Save) an item is in. */
export const rowOf = (tv: boolean, item: Element | null | undefined): Element | null =>
    tv ? item?.closest('.jellyseerr-menu-range') ?? null : null;

/**
 * On a TV a row of controls side by side is one stop on the way up or down, entered at its start; left and right move
 * along it (in a field being typed in, from its edge). The control Left or Right moves to, when that stays in the row.
 */
export function alongRow(tv: boolean, key: string, towardsEnd: string, active: HTMLElement | null, list: readonly HTMLElement[]): HTMLElement | undefined {
    const row = rowOf(tv, active);
    if (!row || !active || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return undefined;
    const forward = key === towardsEnd;
    const typing = active instanceof HTMLInputElement;
    const atEdge = !typing || (forward ? active.selectionEnd === active.value.length : active.selectionStart === 0);
    if (!atEdge) return undefined;
    const controls = list.filter(item => row.contains(item));
    return controls[controls.indexOf(active) + (forward ? 1 : -1)];
}

/** The stop after `from`, `step` one way, from the focused `active`: its row is passed whole, and a row is entered at its start. */
export function nextStop(tv: boolean, list: readonly HTMLElement[], from: number, step: number, active: Element | null): number {
    const row = rowOf(tv, active);
    let to = from + step;
    while (row && rowOf(tv, list[to]) === row) to += step;
    const there = rowOf(tv, list[(to + list.length) % list.length]);
    return there ? list.findIndex(item => there.contains(item)) : to;
}
