import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Signing out | PromptPro",
  description: "Signing you out of PromptPro.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SignOutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
