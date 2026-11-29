import { expect, test } from "./support"

test("X-02: pages are not framed and not sniffed, and the referrer is limited", async ({
  request,
}) => {
  const response = await request.get("/")

  expect(response.headers()["x-frame-options"]).toBe("DENY")
  expect(response.headers()["x-content-type-options"]).toBe("nosniff")
  expect(response.headers()["referrer-policy"]).toBe(
    "strict-origin-when-cross-origin"
  )
})
