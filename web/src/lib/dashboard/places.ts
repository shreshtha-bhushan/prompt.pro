import type { IconName } from "../../ui/icons";

export type Where = "sidebar" | "phone" | "account";
export interface Place { id: string; label: string; href: string; icon: IconName; in: Where[] }

/** Every page of the dashboard. The sidebar, the phone's bar, the account menu and search read this list. */
export const PLACES: Place[] = [
  { id: "home", label: "Home", href: "/dashboard", icon: "home", in: ["sidebar", "phone"] },
  { id: "studio", label: "Studio", href: "/dashboard/optimization", icon: "studio", in: ["sidebar"] },
  { id: "history", label: "History", href: "/dashboard/history", icon: "history", in: ["sidebar", "phone"] },
  { id: "library", label: "Library", href: "/dashboard/library", icon: "library", in: ["sidebar", "phone"] },
  { id: "context", label: "Context", href: "/dashboard/library?project=general", icon: "context", in: ["phone"] },
  { id: "analytics", label: "Analytics", href: "/dashboard/analytics", icon: "analytics", in: ["sidebar"] },
  { id: "settings", label: "Settings", href: "/dashboard/settings", icon: "gear", in: ["account"] },
  { id: "billing", label: "Plans and Billing", href: "/dashboard/billing", icon: "card", in: ["account"] },
  { id: "help", label: "Help", href: "/dashboard/help", icon: "help", in: ["account"] },
];

const LIBRARY = "/dashboard/library";
type Params = Pick<URLSearchParams, "get" | "has">;

export function isHere(place: Place, pathname: string, params: Params): boolean {
  if (place.href.split("?")[0] !== pathname) return false;
  // The prompt library and a project share one address
  return pathname !== LIBRARY || (place.id === "context") === params.has("project");
}

/** General, the notes without a project, has the id null */
export const projectHref = (id: string | null) => `${LIBRARY}?project=${id === null ? "general" : encodeURIComponent(id)}`;
export const projectHere = (id: string | null, pathname: string, params: Params) => pathname === LIBRARY && params.get("project") === (id ?? "general");
