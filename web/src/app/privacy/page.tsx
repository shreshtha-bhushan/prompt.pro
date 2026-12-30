import type { Metadata } from "next";
import { SupportPageShell } from "@/components/support/SupportPageShell";
import { SupportCard } from "@/components/support/SupportCard";

export const metadata: Metadata = {
  title: "Privacy Policy | PromptPro",
  description:
    "Learn how PromptPro collects, protects, and manages user data with industry-standard security and AI training opt-out configurations.",
};

export default function PrivacyPage() {
  return (
    <SupportPageShell backHref="/about" backLabel="About">
      <div className="w-full max-w-[760px] py-4">
        <SupportCard size="lg" className="text-left space-y-8">
          {/* Header */}
          <div className="border-b border-white/[0.08] pb-6">
            <span className="text-[11px] font-mono uppercase tracking-widest text-white/40 block mb-1">
              Privacy & Data Governance
            </span>
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-white font-sans">
              Privacy Policy
            </h1>
            <p className="text-[13px] text-white/40 font-mono mt-1">
              Last updated: December 30, 2026 · Effective immediately
            </p>
          </div>

          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              1. AI Data Training & Privacy
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              PromptPro is built with strict privacy boundaries. We do not sell, rent, or monetize your prompt data. Our extension operates with a local-first heuristic engine on your device. AI optimizations send your prompt to our servers and on to model providers through OpenRouter, whose own data policies apply. While autocomplete is enabled (the default), draft text is also sent as you type.
            </p>
            <p className="text-[13px] text-white/50 leading-relaxed font-sans">
              Upstream inference requests are routed with end-to-end trace correlation (`X-Request-Id`) without attaching identifying account credentials to third-party model providers.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              2. Attaching Context to a Message
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              When you attach context, the extension writes the project&apos;s name and the notes you ticked into the message box of the site you are on (ChatGPT, Claude, Gemini or Grok). Once it is in the message box, that site can read it, and it receives the text when you send the message. Its own privacy policy then applies. You can remove the text before sending.
            </p>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              <strong className="text-white/80">Text you save from a chat:</strong> when you select text and click Save, we store that text, its title and the date. For context notes we also store the name of the AI site and, when the chat has its own address, a link to it. It stays on your device and, when you&apos;re signed in, also syncs to your account, until you delete it. We don&apos;t collect any other AI replies or past conversations on those sites.
            </p>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              <strong className="text-white/80">Text you save from any website:</strong> when you select text on any page, right-click and press Save to PromptPro, Chrome gives the extension that text, the page&apos;s title and its address. The side panel shows them. We store them only if you press Save, and of the address we leave out everything after ? or #. If you don&apos;t save, the text stays in your browser&apos;s memory until the panel shows it or the browser closes. The extension reads nothing else on other websites.
            </p>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              <strong className="text-white/80">Checking a reply:</strong> when you press Check the last reply, the extension reads that one reply, or the text you selected, on your device. We don&apos;t send or store it. If you then press Ask for a fix, it writes a request into the message box, with the text if you had selected some. The AI site receives it when you send the message. Autocomplete doesn&apos;t read the message box while that request is in it.
            </p>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              <strong className="text-white/80">Continuing in another AI:</strong> when you press Continue in another AI, the extension reads the last reply, or the text you selected, on your device and shows you what will go along. When you press Open in and the name of the AI, it opens a new chat there and writes that text into the message box. That site can read it from then on. We don&apos;t send or store the reply, and nothing is sent to the AI until you send it. Autocomplete doesn&apos;t read the message box while that text is in it.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              3. Information We Collect
            </h2>
            <ul className="space-y-2 text-[14px] text-white/60 leading-relaxed list-disc list-inside font-sans">
              <li>
                <strong className="text-white/80">Account Credentials:</strong> User ID, email address, and authentication metadata managed securely via Clerk.
              </li>
              <li>
                <strong className="text-white/80">Prompt Artifacts & History:</strong> Original and rewritten prompt text, quality benchmark metrics, and saved snippets stored in your isolated Supabase workspace.
              </li>
              <li>
                <strong className="text-white/80">Projects & Context Notes:</strong> The names of projects you create and the context notes you save, stored until you delete them: in your account or, for context notes saved while you&apos;re signed out, on your device. Notes you switch on are sent with your prompt when you upgrade it.
              </li>
              <li>
                <strong className="text-white/80">Billing & Membership Data:</strong> Subscription status and plan tier managed through Whop (credit card details are handled directly by payment processors and never touch our servers).
              </li>
              <li>
                <strong className="text-white/80">Usage & Telemetry:</strong> Aggregated feature interactions and error diagnostics collected via PostHog.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              4. Third-Party Service Providers & Sub-processors
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              PromptPro relies on trusted third-party infrastructure providers to deliver our services. Our active sub-processors include:
            </p>
            <div className="space-y-2.5 pt-1">
              {[
                { name: "Clerk", role: "User Authentication & Identity Management", location: "USA" },
                { name: "Supabase", role: "Cloud PostgreSQL Database & Encrypted Storage", location: "USA" },
                { name: "Whop", role: "Subscription Billing & Customer Portal", location: "USA" },
                { name: "PostHog", role: "Product Telemetry & Diagnostic Analytics", location: "USA" },
                { name: "OpenRouter / LLM Providers", role: "Inference Routing for AI Optimizations", location: "USA" },
              ].map((sub, i) => (
                <div
                  key={i}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[13px]"
                >
                  <span className="font-semibold text-white font-mono">{sub.name}</span>
                  <span className="text-white/50">{sub.role}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              5. Data Retention Policy
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              Prompt optimization history and analytical logs are retained for a rolling period of <strong className="text-white/80">180 days</strong>, or <strong className="text-white/80">365 days</strong> on the Ultra plan. When an Ultra plan ends, its older records stay for another 30 days. Older records are deleted automatically by a daily clean-up. Users can manually delete any history item or purge their entire prompt history at any time through their private dashboard.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              6. User Rights (GDPR & CCPA/CPRA)
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              Depending on your jurisdiction, you have the right to access, export, rectify, or delete your personal data. You may delete your prompt history and saved snippets at any time directly through the PromptPro dashboard. For formal data subject access requests (DSAR) or account deletion, email <a href="mailto:privacy@promptpro.dev" className="text-white hover:underline underline-offset-4">privacy@promptpro.dev</a>.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              7. Security Safeguards
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              We employ HTTPS encryption in transit, strict Row Level Security (RLS) policies in PostgreSQL, and serverless rate limiting to safeguard user workspaces against unauthorized access.
            </p>
          </section>

          {/* Section 8 */}
          <section className="space-y-3 border-t border-white/[0.08] pt-6">
            <h2 className="text-[18px] font-semibold text-white font-sans">
              8. Contact Us
            </h2>
            <p className="text-[14px] text-white/60 leading-relaxed font-sans">
              If you have questions regarding this Privacy Policy or wish to exercise your privacy rights, please email{" "}
              <a
                href="mailto:privacy@promptpro.dev"
                className="text-white hover:underline underline-offset-4"
              >
                privacy@promptpro.dev
              </a>
              .
            </p>
          </section>
        </SupportCard>
      </div>
    </SupportPageShell>
  );
}
