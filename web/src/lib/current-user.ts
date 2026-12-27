import { cache } from "react"
import { currentUser } from "@clerk/nextjs/server"

/** The signed-in Clerk user, looked up once per page render and shared by the layout and the page */
export const getCurrentUser = cache(() => currentUser())
