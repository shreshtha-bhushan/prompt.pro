const used = new WeakSet<Promise<unknown>>()

/**
 * An answer the server started together with the page, for its first showing only.
 * Going back in the browser brings the page back with the same, by then old, answer:
 * null then tells the caller to ask again. Null also if the answer did not arrive.
 */
export async function takeServerAnswer<T>(
  answer: Promise<T | null> | undefined
): Promise<T | null> {
  if (!answer || used.has(answer)) return null
  used.add(answer)
  try {
    return await answer
  } catch {
    return null
  }
}
