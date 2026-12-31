import type { Metadata } from "next"
import { SignUp } from "@clerk/nextjs"
import { AuthLayout } from "@/components/auth/AuthLayout"

export const metadata: Metadata = {
  title: "Create your account",
  description:
    "Create a PromptPro account. Free, with 50 credits every month.",
}

export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/login"
      />
    </AuthLayout>
  )
}
