/**
 * The proxies whose `x-forwarded-for` entries we trust, for rate limits
 * (CR-8). Behind Traefik or Coolify the header carries the client and the proxy
 * hops; Better Auth can only tell the client apart when the proxies are listed.
 * Without this, every visitor shares one rate-limit bucket.
 *
 * `TRUSTED_PROXY_CIDRS` is a comma-separated list of IPs or CIDR ranges.
 */
const ENTRY =
  /^(?:(?:\d{1,3}\.){3}\d{1,3}(?:\/(?:[0-9]|[12]\d|3[0-2]))?|[0-9a-fA-F:]+(?:\/(?:[0-9]|[1-9]\d|1[01]\d|12[0-8]))?)$/

export function parseTrustedProxies(raw: string | undefined): string[] {
  if (!raw) return []

  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)

  for (const entry of entries) {
    if (!ENTRY.test(entry) || (!entry.includes(".") && !entry.includes(":"))) {
      throw new RangeError(`TRUSTED_PROXY_CIDRS has an invalid entry: ${entry}`)
    }
  }

  return entries
}
