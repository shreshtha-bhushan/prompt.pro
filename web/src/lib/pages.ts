/** Reads a long list in parts, each small enough for one answer of ours: the host refuses answers over 4.5 MB. */
type Ask<T> = (after: string) => PromiseLike<{ data: T[] | null; error: unknown }>;

/** What one question to the database may return. */
export const PAGE_ROWS = 500;
const PAGE_BYTES = 3_000_000;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Before every id there is */
const START = "00000000-0000-0000-0000-000000000000";

/** Where a request wants to begin: "" for the beginning, null when it does not ask for parts, undefined when it makes no sense. */
export function pageStart(address: string): string | null | undefined {
  const after = new URL(address).searchParams.get("after");
  return after === null || after === "" || ID.test(after) ? after : undefined;
}

/** `ask` gives at most PAGE_ROWS rows after this id, sorted by id. `next` is where the next part begins, null at the end. */
export async function readPage<T extends { id: string }>(ask: Ask<T>, after: string): Promise<{ rows: T[]; next: string | null }> {
  const { data, error } = await ask(after || START);
  if (error || !data) throw error ?? new Error("nothing was read");
  const rows: T[] = [];
  let bytes = 0;
  for (const row of data) {
    bytes += Buffer.byteLength(JSON.stringify(row));
    if (rows.length && bytes > PAGE_BYTES) return { rows, next: rows[rows.length - 1].id };
    rows.push(row);
  }
  return { rows, next: data.length < PAGE_ROWS ? null : rows[rows.length - 1].id };
}
