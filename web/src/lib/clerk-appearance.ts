import type { ComponentProps } from "react"
import type { ClerkProvider } from "@clerk/nextjs"

export type ClerkAppearance = NonNullable<ComponentProps<typeof ClerkProvider>["appearance"]>
export type ClerkWords = NonNullable<ComponentProps<typeof ClerkProvider>["localization"]>

/* The colours of ui/tokens.css. Clerk mixes shades from them, so they are written out here. */
const ink = "#fafafa", soft = "#aeaeb2", surface = "#1c1c1e", raised = "#2c2c2e", bad = "#ff6961"
const line = "inset 0 0 0 1px rgb(255 255 255 / .08)"
/* Clerk marks the focus with one of these */
const ring = { outline: "0", boxShadow: "inset 0 0 0 2px #fafafa !important" }
const focused = { "&:focus": ring, "&:focus-within": ring, "&[data-focus-within=true]": ring }

const field = {
  height: "54px", minHeight: "54px", maxHeight: "none", borderRadius: "16px", border: "0", background: surface, color: ink, fontSize: "17px", boxShadow: line,
  "&:hover": { boxShadow: "inset 0 0 0 1px rgb(255 255 255 / .16)" }, ...focused,
}
const tick = { "&[type=checkbox]": { flex: "none", width: "22px", height: "22px", minHeight: "0", padding: "0", borderRadius: "7px" } }
const wide = { height: "54px", borderRadius: "27px", fontSize: "17px" }
const link = { color: ink, fontSize: "15px", fontWeight: 600, "&:hover": { color: ink, textDecoration: "underline" } }

/** Sign in, sign up, the code, a new password: every step stands on our own page (AuthLayout), so Clerk's card has no box of its own. */
const onPage: ClerkAppearance["signIn"] = {
  options: { socialButtonsVariant: "blockButton" },
  elements: {
    rootBox: { width: "100%" },
    cardBox: { width: "100%", maxWidth: "none", border: "0", borderRadius: "0", boxShadow: "none", background: "transparent", overflow: "visible" },
    card: { padding: "0", gap: "28px", border: "0", borderRadius: "0", boxShadow: "none", background: "transparent", overflow: "visible" },
    main: { gap: "24px" },
    header: { gap: "10px", alignItems: "flex-start", textAlign: "start" },
    headerTitle: { fontSize: "clamp(32px, 8vw, 42px)", lineHeight: "1.1", fontWeight: 700, letterSpacing: "-.035em", color: ink },
    headerSubtitle: { fontSize: "17px", lineHeight: "26px", color: soft },
    formFieldLabel: { fontSize: "15px", lineHeight: "20px", fontWeight: 550, color: ink },
    // a tick box is one of these too
    formFieldInput: { ...field, padding: "0 18px", ...tick },
    // a field with a button in it: the ring goes round both
    formFieldInputGroup: { ...field, "& input": { background: "transparent" }, "& input, & input:focus": { boxShadow: "none !important" } },
    formFieldCheckboxLabel: { fontSize: "16px", color: ink },
    phoneInputBox: field,
    formFieldInputShowPasswordButton: { width: "44px", height: "44px", color: soft, "&:hover": { color: ink } },
    formFieldAction: link,
    formFieldErrorText: { fontSize: "15px", lineHeight: "20px", color: bad },
    formFieldHintText: { fontSize: "14px", lineHeight: "20px", color: soft },
    formFieldSuccessText: { fontSize: "14px", lineHeight: "20px", color: soft },
    formButtonPrimary: { ...wide, fontWeight: 650, border: "0", boxShadow: "none", background: "#fff", color: "#0a0a0c", "&:hover": { background: "#e5e5ea" }, "&:active": { transform: "scale(.985)" } },
    formButtonReset: { ...link, alignSelf: "center" },
    formResendCodeLink: link,
    backLink: link,
    socialButtonsBlockButton: { ...wide, border: "0", background: raised, boxShadow: line, color: ink, "&:hover": { background: "#3a3a3c" } },
    socialButtonsBlockButtonText: { fontSize: "17px", fontWeight: 600 },
    socialButtonsProviderIcon: { width: "20px", height: "20px" },
    alternativeMethodsBlockButton: { ...wide, border: "0", background: raised, boxShadow: line, color: ink, "&:hover": { background: "#3a3a3c" } },
    alternativeMethodsBlockButtonText: { fontSize: "16px", fontWeight: 600 },
    dividerText: { fontSize: "14px", color: soft },
    otpCodeField: { width: "100%", alignItems: "stretch" },
    otpCodeFieldInputContainer: { width: "100%" },
    otpCodeFieldInputs: { width: "100%", gap: "10px", justifyContent: "flex-start" },
    otpCodeFieldInput: { flex: "1 1 0", width: "auto", minWidth: "0", maxWidth: "66px", height: "66px", minHeight: "66px", borderRadius: "16px", border: "0", background: surface, boxShadow: line, color: ink, fontSize: "26px", fontWeight: 650, ...focused },
    otpCodeFieldErrorText: { fontSize: "15px", color: bad },
    identityPreview: { justifyContent: "flex-start", gap: "8px", margin: "0", padding: "0", border: "0", background: "none", boxShadow: "none" },
    identityPreviewText: { fontSize: "16px", color: ink },
    identityPreviewEditButton: { width: "32px", height: "32px", color: soft, "&:hover": { color: ink } },
    alert: { borderRadius: "16px", padding: "14px 16px" },
    alertText: { fontSize: "15px", lineHeight: "22px" },
    footer: { margin: "0", background: "none", "&::before": { display: "none" } },
    footerItem: { padding: "20px 0 0", border: "0", justifyContent: "flex-start" },
    footerAction: { margin: "0", padding: "0", justifyContent: "flex-start" },
    footerActionText: { fontSize: "16px", color: soft },
    footerActionLink: { ...link, fontSize: "16px" },
  },
}

/** Clerk's screens in our look. What stands at the top holds for its windows too: account settings opens in one, so nothing here may set a width. */
export const clerkAppearance: ClerkAppearance = {
  variables: {
    colorPrimary: ink, colorPrimaryForeground: "#0a0a0c", colorBackground: surface, colorForeground: ink,
    colorMuted: "#232326", colorMutedForeground: soft, colorInput: raised, colorInputForeground: ink, colorNeutral: "#ffffff",
    colorDanger: bad, colorSuccess: "#30d158", colorWarning: "#ff9f0a", colorBorder: "rgb(255 255 255 / .12)",
    colorRing: "rgb(255 255 255 / .4)", colorModalBackdrop: "rgb(0 0 0 / .64)", borderRadius: "12px", fontSize: "15px",
    fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
  },
  signIn: onPage,
  signUp: onPage,
  userProfile: {
    elements: {
      modalContent: { borderRadius: "28px", outline: "0" },
      badge: { background: "rgb(255 255 255 / .1)", color: ink, boxShadow: "none" },
      cardBox: { borderRadius: "28px", boxShadow: "0 32px 80px rgb(0 0 0 / .6), 0 0 0 1px rgb(255 255 255 / .1)" },
      navbar: { background: "#141416" },
      formFieldInput: { minHeight: "44px", fontSize: "16px", ...tick },
      formButtonPrimary: { height: "40px", padding: "0 18px", borderRadius: "20px", boxShadow: "none", border: "0" },
      formButtonReset: { height: "40px", padding: "0 18px", borderRadius: "20px", color: ink },
    },
  },
}

export const clerkWords: ClerkWords = {
  signIn: {
    start: { title: "Welcome back", subtitle: "Sign in to PromptPro.", actionText: "New here?", actionLink: "Create an account" },
    password: { title: "Enter your password", subtitle: "" },
    emailCode: { title: "Check your email", subtitle: "We sent you a code. Enter it here to sign in.", resendButton: "Didn’t get a code? Send it again" },
    forgotPasswordAlternativeMethods: { title: "Forgot your password?" },
    forgotPassword: { title: "Check your email", subtitle: "Enter the code we sent, then choose a new password.", subtitle_email: "Enter the code we sent, then choose a new password.", resendButton: "Didn’t get a code? Send it again" },
    resetPassword: { title: "Choose a new password", formButtonPrimary: "Save the password" },
    resetPasswordMfa: { detailsLabel: "First we need to check that it’s you." },
  },
  signUp: {
    start: { title: "Create your account", subtitle: "Free, with 50 credits every month.", actionText: "Already have an account?", actionLink: "Sign in" },
    emailCode: { title: "Check your email", subtitle: "We sent you a code. Enter it here to go on.", resendButton: "Didn’t get a code? Send it again" },
  },
}
