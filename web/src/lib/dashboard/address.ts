/** Changes what is open in the address, without asking the server for the page again. Next.js tells `useSearchParams`. */
export function setAddress(values: Record<string, string | null>, how: "push" | "replace" = "push"): void {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(values)) if (value === null) url.searchParams.delete(name); else url.searchParams.set(name, value);
  if (url.href !== location.href) history[`${how}State`](null, "", url);
}
