import { randomUUID } from "node:crypto"
import {
  addBookingForTourist,
  approveReviewsForListing,
  createListingWithStatus,
  createVendorFor,
  fulfilBookingForTourist,
  latestBookingFor,
  paymentForBooking,
  setVendorOnboarded,
} from "./db"
import { createVerifiedUser, expect, signInAndWait, test } from "./support"

test("E3-S3-02 / E2E-06: a visitor's review of a fulfilled place is hidden until approved, then shows on the listing", async ({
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
    `E2E Review Walk ${randomUUID().slice(0, 8)}`,
    "PUBLISHED"
  )

  const tourist = await createVerifiedUser(request)
  await addBookingForTourist(listing.id, tourist.email)
  const booking = await latestBookingFor(tourist.email)
  await paymentForBooking(booking.id, 1500)
  await fulfilBookingForTourist(booking.id)

  await signInAndWait(page, tourist.email, tourist.password)
  await page.goto(`/account/bookings/${booking.id}`)
  await page.getByLabel("Your rating").selectOption("4")
  await page.getByLabel("Your review (optional)").fill("Lovely walk")
  await page.getByRole("button", { name: "Post review" }).click()
  // The page refreshes to the review status; the form is replaced by it.
  await expect(
    page.getByText("Your review is awaiting approval.")
  ).toBeVisible()

  // Not published yet: the listing says so and does not show the text.
  await page.goto(`/listings/${listing.slug}`)
  await expect(page.getByText("No reviews yet.")).toBeVisible()
  await expect(page.getByText("Lovely walk")).toHaveCount(0)

  // Once an admin approves it, it shows, with the average.
  await approveReviewsForListing(listing.id)
  await page.goto(`/listings/${listing.slug}`)
  await expect(page.getByText("Lovely walk")).toBeVisible()
  await expect(page.getByText("4.0 average from 1 review")).toBeVisible()
})
