/** Next.js mounts a template again for every page. So each page starts at its top, and comes in with a short fade. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="view">{children}</div>
}
