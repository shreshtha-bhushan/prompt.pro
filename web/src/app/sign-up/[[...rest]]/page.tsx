import type { Metadata } from "next"
import { SignUp } from "@clerk/nextjs"
import { AuthLayout } from "@/components/auth/AuthLayout"
import { signupSource } from "@/lib/signup-source"

export const metadata: Metadata = {
  title: "Create your account",
  description:
    "Create a PromptPro account. Free, with 50 credits every month.",
}

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const source = signupSource(await searchParams)
  return (
    <AuthLayout>
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/login"
        // Kept with the new account, so that it can be counted. Missing on the later steps, which must not empty it.
        unsafeMetadata={Object.keys(source).length ? { source } : undefined}
      />
    </AuthLayout>
  )
}
