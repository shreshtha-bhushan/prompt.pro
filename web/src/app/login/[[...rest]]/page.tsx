import type { Metadata } from "next"
import { SignIn } from "@clerk/nextjs"
import { AuthLayout } from "@/components/auth/AuthLayout"

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Sign in to PromptPro for your history, your library and your projects.",
}

export default function LoginPage() {
  return (
    <AuthLayout>
      <SignIn
        routing="path"
        path="/login"
        signUpUrl="/sign-up"
      />
    </AuthLayout>
  )
}
