"use client"
import { useAuth, useClerk, useUser } from "@clerk/nextjs"
import { useEffect } from "react"

function postSignOut() {
  window.postMessage({ type: "PROMPT_PRO_SYNC_SIGNOUT" }, window.location.origin)
}

export function ExtensionSync() {
  const clerk = useClerk()
  const { getToken, isLoaded: isAuthLoaded } = useAuth()
  const { user, isLoaded: isUserLoaded } = useUser()

  // Clerk ends the session, loads the next page, and only then reports that there is no
  // user. If that page is slow or the tab is closed, the extension would stay signed in.
  useEffect(() => {
    let hadSession = false
    return clerk.addListener(({ client }) => {
      const hasSession = !!client?.signedInSessions.length
      if (hadSession && !hasSession) postSignOut()
      hadSession = hasSession
    })
  }, [clerk])

  useEffect(() => {
    let intervalId: NodeJS.Timeout;
    let stopped = false;

    if (!isAuthLoaded || !isUserLoaded) return;

    if (!user) {
      postSignOut()
      return
    }

    const syncToken = async () => {
      try {
        // Use standard Clerk token since the extension calls our Next.js API
        const token = await getToken()
        // The user may have signed out while we waited
        if (token && !stopped) {
          window.postMessage({
            type: "PROMPT_PRO_SYNC_TOKEN",
            payload: {
              token,
              user: {
                id: user.id,
                email: user.primaryEmailAddress?.emailAddress || "",
                name: user.fullName || "",
                username: user.username || "",
                picture: user.imageUrl || null,
                role: (user.publicMetadata as any)?.role || ""
              }
            }
          }, window.location.origin)
        }
      } catch (err) {
        console.error("Failed to sync extension token", err)
      }
    }

    // Initial sync
    syncToken()
    
    // Sync periodically to handle race conditions if the content script loads slightly late
    intervalId = setInterval(syncToken, 2000)

    return () => {
      stopped = true
      if (intervalId) clearInterval(intervalId)
    }
  }, [user, getToken])

  return null
}
