import { randomUUID } from "node:crypto"
import {
  addBookingForTourist,
  createListingWithStatus,
  createVendorFor,
  latestBookingFor,
  paymentForBooking,
  remainingPlacesForListing,
  setVendorOnboarded,
} from "./db"
import { createVerifiedUser, expect, signInAndWait, test } from "./support"

test("E2E-05: a visitor cancels a place more than the window ahead; the refund is shown and the place comes back", async ({
  page,
  request,
}) => {
  const vendorUser = await createVerifiedUser(request)
  const vendor = await createVendorFor(vendorUser.email, "APPROVED", {
    stripeAccountId: `acct_e2e_${randomUUID().slice(0, 8)}`,
  })
  await setVendorOnboarded(vendor.id)
  const listing = await createListingWithStatus(
    vendor.id,
    `E2E Cancel Walk ${randomUUID().slice(0, 8)}`,
    "PUBLISHED"
  )

  const tourist = await createVerifiedUser(request)
  await addBookingForTourist(listing.id, tourist.email)
  await paymentForBooking((await latestBookingFor(tourist.email)).id, 1500)
  const before = await remainingPlacesForListing(listing.id)

  await signInAndWait(page, tourist.email, tourist.password)
  await page.goto(
    `/account/bookings/${(await latestBookingFor(tourist.email)).id}`
  )
  await expect(
    page.getByText("Cancelling now refunds £15.00 (100%).")
  ).toBeVisible()
  await page.getByRole("button", { name: "Cancel this place" }).click()

  // The page refreshes to the cancelled state; the form (and its message) is gone.
  await expect(page.getByText("Status: cancelled")).toBeVisible()
  await expect(page.getByText("cancelled", { exact: true })).toBeVisible()
  expect(await remainingPlacesForListing(listing.id)).toBe(before + 1)
})
