/** What is taken out of everything that the browser sends to PostHog */

/** A web address without its query, which can hold a token or an ID. Campaign names stay. Any other text comes back as it is. */
export function bareAddress(text: string): string {
  if (!/^https?:\/\//i.test(text)) return text
  try {
    const { origin, pathname, searchParams } = new URL(text)
    const kept = new URLSearchParams([...searchParams].filter(([name]) => name.startsWith("utm_"))).toString()
    return origin + pathname + (kept && `?${kept}`)
  } catch {
    return text.split(/[?#]/)[0]
  }
}

/** The same value with every web address in it made bare */
export function withBareAddresses<T>(value: T): T {
  if (typeof value === "string") return bareAddress(value) as T
  if (Array.isArray(value)) return value.map(withBareAddresses) as T
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, withBareAddresses(one)])) as T
  return value
}

const DRAWN = new Set(["class", "style", "id", "width", "height", "viewBox", "d", "fill", "stroke", "rel", "type", "role"])
/** For recordings: only the attributes that draw the page are kept. Labels, titles and links can hold the name of a project. */
export const maskAttribute = (name: string, value: string) => (DRAWN.has(name) || name.startsWith("rr_") ? value : "***")
