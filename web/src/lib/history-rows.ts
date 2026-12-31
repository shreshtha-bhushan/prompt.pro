import type { Page, Upgrade } from "./dashboard/rows";

/** How many the server sends along with the page. The rest loads in the browser. */
export const FIRST_ROWS = 30;
/** Null when they could not be read; the browser then asks for itself. */
export type FirstRows = Promise<Page<Upgrade> | null>;
