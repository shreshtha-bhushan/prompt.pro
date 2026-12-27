/** Fades page content in. Plain CSS, so it is visible before JavaScript has loaded. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return <div className="page-enter-slow flex-1 flex flex-col">{children}</div>
}
