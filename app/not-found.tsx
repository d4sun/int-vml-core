import Link from "next/link"
import { SiteChrome } from "@/components/brand/site-chrome"

export default function NotFound() {
  return (
    <SiteChrome>
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-3xl font-bold text-vml-ink">Page not found</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          That page does not exist, or has moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block font-medium text-vml-navy underline-offset-4 hover:underline"
        >
          Back to the home page
        </Link>
      </div>
    </SiteChrome>
  )
}
