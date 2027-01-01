/**
 * The answer to the cookie question. It is a cookie, so that promptpro.one and the web app
 * share it and nobody is asked twice. The landing page has the same code in lib/visit.ts.
 */
export type Choice = "accepted" | "declined"

const NAME = "promptpro_cookie_consent"
const YEAR = 31_536_000
const known = (value: string | null | undefined): Choice | null => (value === "accepted" || value === "declined" ? value : null)

export const consentCookie = (choice: Choice, { hostname, protocol }: Pick<URL, "hostname" | "protocol">) =>
  [
    `${NAME}=${choice}`,
    "Path=/",
    `Max-Age=${YEAR}`,
    "SameSite=Lax",
    /(^|\.)promptpro\.one$/.test(hostname) && "Domain=promptpro.one",
    protocol === "https:" && "Secure",
  ]
    .filter(Boolean)
    .join("; ")

/** Null until a choice is made */
export function readConsent(): Choice | null {
  const cookie = document.cookie.split("; ").find((one) => one.startsWith(`${NAME}=`))
  if (cookie) return known(cookie.slice(NAME.length + 1))
  try {
    return known(localStorage.getItem(NAME)) // where it was kept until January 2027
  } catch {
    return null
  }
}

export function writeConsent(choice: Choice): void {
  document.cookie = consentCookie(choice, location)
}
