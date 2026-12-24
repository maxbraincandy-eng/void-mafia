/** The owner closed the table we were at: the "you were removed" notices stay quiet and say this instead. */
let at = 0;
export const markTableClosed = (): void => { at = Date.now(); };
export const tableJustClosed = (): boolean => Date.now() - at < 8000;
