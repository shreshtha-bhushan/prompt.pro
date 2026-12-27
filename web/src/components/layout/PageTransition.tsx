/** Fades a page in. Plain CSS, so the page is visible before JavaScript has loaded. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-enter" style={{ minHeight: '100%' }}>
      {children}
    </div>
  )
}
