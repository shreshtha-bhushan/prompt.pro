import type { ReactNode } from "react"
import Link from "next/link"
import { PromptSparkleIcon } from "@/components/shared/PromptSparkleIcon"
import { LogoShader } from "@/ui/logo-shader"
import "./auth.css"

/** Sign in and sign up with all their steps: the form at the left, our logo at the right. A phone has only the form. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-form">
        <header><Link href="/"><PromptSparkleIcon size={26} aria-hidden /><span>PromptPro</span></Link></header>
        <main>{children}</main>
        <footer><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
      </div>
      <aside aria-hidden="true"><LogoShader look="door" /><p>Your prompts, upgraded.</p></aside>
    </div>
  )
}
