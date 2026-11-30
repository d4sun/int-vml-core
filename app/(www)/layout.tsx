import type { ReactNode } from "react"
import { SiteChrome } from "@/components/brand/site-chrome"

// The public site. Pages here may be static (CR-12): this layout reads no
// request headers or cookies.
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <SiteChrome>{children}</SiteChrome>
}
