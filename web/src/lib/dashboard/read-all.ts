/** Supabase gives at most 1,000 rows for one question. This asks again until there are no more, or until `most`. */
type Answer<T> = { data: T[] | null; error: unknown };

/** `ask` must sort by something unique. Null when any part could not be read. */
export async function readAll<T>(ask: (from: number, to: number) => PromiseLike<Answer<T>>, most = 10_000): Promise<{ rows: T[]; complete: boolean } | null> {
  const rows: T[] = [];
  while (rows.length < most) {
    const { data, error } = await ask(rows.length, Math.min(rows.length + 1000, most) - 1);
    if (error || !data) return null;
    if (!data.length) return { rows, complete: true };
    rows.push(...data);
  }
  return { rows, complete: false };
}
