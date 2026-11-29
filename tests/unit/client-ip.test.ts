import { describe, expect, it } from "vitest"
import { parseTrustedProxies } from "@/lib/security/client-ip"

describe("trusted proxies for rate limits (X-02)", () => {
  it("nothing configured trusts no proxy", () => {
    expect(parseTrustedProxies(undefined)).toEqual([])
    expect(parseTrustedProxies("   ")).toEqual([])
  })

  it("reads IPs and CIDR ranges, IPv4 and IPv6, trimmed", () => {
    expect(
      parseTrustedProxies(" 10.0.0.1 , 172.16.0.0/12,2001:db8::/32 ")
    ).toEqual(["10.0.0.1", "172.16.0.0/12", "2001:db8::/32"])
  })

  it.each(["not-an-ip", "10.0.0.0/33", "10.0.0.1;rm", "2001:db8::/200"])(
    "refuses %s, so a typo cannot silently trust nobody",
    (entry) => {
      expect(() => parseTrustedProxies(entry)).toThrow(RangeError)
    }
  )
})
