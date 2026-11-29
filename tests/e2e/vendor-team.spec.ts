import { randomUUID } from "node:crypto"
import { createVendorFor, setVendorOnboarded } from "./db"
import { createVerifiedUser, expect, signInAndWait, test } from "./support"

test("E7-S1-02: an owner adds a verified account to the team; that account sees only the owner notice", async ({
  page,
  request,
}) => {
  const owner = await createVerifiedUser(request)
  const vendor = await createVendorFor(owner.email, "APPROVED", {
    stripeAccountId: `acct_e2e_${randomUUID().slice(0, 8)}`,
  })
  await setVendorOnboarded(vendor.id)
  const staff = await createVerifiedUser(request)

  await signInAndWait(page, owner.email, owner.password)
  await page.goto("/vendor/team")
  await page.getByLabel("Email of an existing account").fill(staff.email)
  await page.getByRole("button", { name: "Add to team" }).click()
  await expect(page.getByRole("status")).toContainText("Added")
  await expect(
    page.getByRole("listitem").filter({ hasText: staff.email })
  ).toBeVisible()

  await signInAndWait(page, staff.email, staff.password)
  await page.goto("/vendor/team")
  await expect(
    page.getByText("Only the owner of this vendor can manage the team.")
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Add to team" })).toHaveCount(0)
})
