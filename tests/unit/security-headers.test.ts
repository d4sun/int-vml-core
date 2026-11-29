import { describe, expect, it } from "vitest"
import { SECURITY_HEADERS } from "@/lib/security/headers"

describe("security headers (X-02)", () => {
  const value = (key: string) =>
    SECURITY_HEADERS.find((h) => h.key === key)?.value

  it("stops MIME sniffing and framing of the site", () => {
    expect(value("X-Content-Type-Options")).toBe("nosniff")
    expect(value("X-Frame-Options")).toBe("DENY")
  })

  it("limits what the referrer and the browser features can do", () => {
    expect(value("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
    expect(value("Permissions-Policy")).toContain("camera=()")
    expect(value("Strict-Transport-Security")).toMatch(/max-age=\d+/)
  })
})
