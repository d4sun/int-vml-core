import { randomUUID } from "node:crypto"
import {
  addBookingForTourist,
  createListingWithStatus,
  createVendorFor,
  fulfilBookingForTourist,
  latestBookingFor,
  pendingReviewFor,
  setVendorOnboarded,
} from "./db"
import {
  SEED,
  SEED_PASSWORD,
  createVerifiedUser,
  expect,
  signInAndWait,
  test,
} from "./support"

test("E9-S3-02: an admin approves a waiting review, and it then shows on the listing with its average", async ({
  page,
  request,
}) => {
  const vendorUser = await createVerifiedUser(request)
  const vendor = await createVendorFor(vendorUser.email, "APPROVED", {
    stripeAccountId: `acct_e2e_${randomUUID().slice(0, 8)}`,
  })
  await setVendorOnboarded(vendor.id)
  const title = `E2E Moderate Walk ${randomUUID().slice(0, 8)}`
  const listing = await createListingWithStatus(vendor.id, title, "PUBLISHED")

  const tourist = await createVerifiedUser(request)
  await addBookingForTourist(listing.id, tourist.email)
  await fulfilBookingForTourist((await latestBookingFor(tourist.email)).id)
  await pendingReviewFor(listing.id, tourist.email, "Worth every minute")

  await signInAndWait(page, SEED.admin, SEED_PASSWORD)
  await page.goto("/admin/reviews")
  const row = page
    .getByRole("listitem")
    .filter({ hasText: "Worth every minute" })
  await expect(row).toBeVisible()
  await row.getByRole("button", { name: "Approve" }).click()
  await expect(page.getByText("Worth every minute")).toHaveCount(0)

  await page.goto(`/listings/${listing.slug}`)
  await expect(page.getByText("Worth every minute")).toBeVisible()
  await expect(page.getByText("4.0 average from 1 review")).toBeVisible()
})
