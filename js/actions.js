/* Shared registry of UI actions, referenced by data-click / data-change / data-input / data-submit. */
export const actions = {};
export function go(page, sub = '') { location.hash = `#/${page}${sub ? '/' + sub : ''}`; }
