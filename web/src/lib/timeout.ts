/** Reject if `work` takes longer than `ms`. The work itself is not cancelled. */
export function withTimeout<T>(work: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), Math.max(0, ms));
  });
  return Promise.race([Promise.resolve(work), limit]).finally(() => clearTimeout(timer));
}
