import type { ReactNode } from "react"
import { SiteFooter } from "@/components/brand/site-footer"
import { SiteHeader } from "@/components/brand/site-header"

/**
 * The public site's header, main column and footer (E11-S0-01). Used by the
 * public group and by the admin and vendor areas until their own shells
 * replace it (E11-S0-03), so no page loses its chrome in the move.
 */
export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </>
  )
}
