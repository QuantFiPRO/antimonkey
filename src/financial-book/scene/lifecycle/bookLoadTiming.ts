/**
 * User Timing marks for the book's load phases (`book:<phase>`), readable in
 * DevTools' Performance panel or `performance.getEntriesByType("mark")`.
 */
export const markBookLoad = (phase: string) => { try { performance.mark(`book:${phase}`); } catch { /* User Timing is optional. */ } };
