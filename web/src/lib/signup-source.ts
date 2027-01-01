/** Where somebody came from before they made an account. It comes from the address of the sign-up page, so anybody can write anything in it. */
const PARTS = ["from", "utm_source", "utm_medium", "utm_campaign"] as const
export type SignupSource = Partial<Record<(typeof PARTS)[number], string>>

export function signupSource(given: unknown): SignupSource {
  if (!given || typeof given !== "object") return {}
  const values = given as Record<string, unknown>
  return Object.fromEntries(
    PARTS.flatMap((name) => {
      const value = values[name]
      return typeof value === "string" && /^[\w.-]{1,64}$/.test(value) ? [[name, value]] : []
    })
  )
}
