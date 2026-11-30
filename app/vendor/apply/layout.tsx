import type { ReactNode } from "react"
import { SiteChrome } from "@/components/brand/site-chrome"

// Applicants are not vendors yet, so this sits outside the VENDOR-only portal
// and keeps the public chrome (E11-S0-01).
export default function ApplyLayout({ children }: { children: ReactNode }) {
  return <SiteChrome>{children}</SiteChrome>
}
