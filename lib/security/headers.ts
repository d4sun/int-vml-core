/**
 * Response headers for every page (X-02). Deliberately conservative: no
 * Content-Security-Policy here, because a strict one needs nonces and the
 * inline scripts Next emits, which must be tested with the app before it is
 * switched on.
 */
export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
] as const
