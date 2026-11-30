import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * The URL paths the app serves, from its file tree (E11-S0-01). Route groups
 * such as (www) add no URL segment. Any change to this list is a deliberate
 * change to a URL; update the list in the same PR.
 */
const EXPECTED = [
  "/",
  "/account/bookings",
  "/account/bookings/[id]",
  "/account/profile",
  "/admin",
  "/admin/bookings/[id]",
  "/admin/categories",
  "/admin/disputes",
  "/admin/ledger",
  "/admin/listings",
  "/admin/listings/[id]",
  "/admin/metrics",
  "/admin/reviews",
  "/admin/vendors",
  "/admin/vendors/[id]",
  "/api/auth/[...all]",
  "/api/bookings/[id]/status",
  "/api/dev/storage/[...key]",
  "/api/dev/stripe-fake/checkout",
  "/api/dev/stripe-fake/onboard",
  "/api/webhooks/stripe",
  "/cart",
  "/[category]",
  "/checkout/processing",
  "/event/[slug]",
  "/explore",
  "/forgot-password",
  "/listings/[slug]",
  "/register",
  "/reset-password",
  "/sign-in",
  "/trips",
  "/trips/[id]",
  "/vendor",
  "/vendor/apply",
  "/vendor/bookings",
  "/vendor/earnings",
  "/vendor/listings",
  "/vendor/listings/[id]",
  "/vendor/listings/new",
  "/vendor/payouts/setup",
  "/vendor/team",
  "/verify-email/complete",
]

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/^(page|route)\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

function urlsFromTree(): string[] {
  const root = join(process.cwd(), "app")
  const urls = walk(root, []).map((file) => {
    const rel = relative(root, file).split(sep).slice(0, -1)
    const segments = rel.filter((s) => !/^\(.*\)$/.test(s))
    return "/" + segments.join("/") || "/"
  })
  return [...new Set(urls)].sort()
}

describe("route inventory (E11-S0-01)", () => {
  it("TC-E11S0-01: the URLs served are unchanged by the chrome split", () => {
    expect(urlsFromTree()).toEqual([...EXPECTED].sort())
  })
})
