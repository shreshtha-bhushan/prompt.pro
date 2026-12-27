import { PageTransition } from "@/components/layout/PageTransition"

/** Next.js mounts a template again for every page, which replays the fade */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full">
      <PageTransition>{children}</PageTransition>
    </div>
  )
}
