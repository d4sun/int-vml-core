import { randomUUID } from "node:crypto"
import { PrismaClient, type VendorStatus } from "@prisma/client"

let client: PrismaClient | undefined

function db(): PrismaClient {
  client ??= new PrismaClient()

  return client
}

export async function closeDb(): Promise<void> {
  await client?.$disconnect()
  client = undefined
}

/**
 * Creates a vendor (with an owner, so the queue has an applicant to show)
 * directly in the database. Names are unique so tests find their own rows in
 * a database that earlier runs have already filled.
 */
export async function createVendor(status: VendorStatus): Promise<{
  id: string
  name: string
  ownerName: string
  ownerEmail: string
}> {
  const suffix = randomUUID().slice(0, 8)
  const ownerName = `Olive ${suffix}`
  const owner = await db().user.create({
    data: {
      name: ownerName,
      email: `owner-${suffix}@example.com`,
      emailVerified: true,
      platformRole: "VENDOR",
    },
  })
  const vendor = await db().vendor.create({
    data: {
      name: `E2E Vendor ${suffix}`,
      slug: `e2e-vendor-${suffix}`,
      status,
      members: { create: { userId: owner.id, role: "OWNER" } },
    },
  })

  return {
    id: vendor.id,
    name: vendor.name,
    ownerName,
    ownerEmail: owner.email,
  }
}

/**
 * Makes an existing (registered, verified) user a member of a new vendor with
 * the given status, promoting them to VENDOR as approval would. Returns the
 * vendor so a second user can be attached with `addVendorMember`.
 */
export async function createVendorFor(
  email: string,
  status: VendorStatus,
  options: { stripeAccountId?: string } = {}
): Promise<{ id: string; name: string }> {
  const suffix = randomUUID().slice(0, 8)
  const user = await db().user.update({
    where: { email },
    data: { platformRole: "VENDOR" },
  })
  const vendor = await db().vendor.create({
    data: {
      name: `E2E Payout ${suffix}`,
      slug: `e2e-payout-${suffix}`,
      status,
      ...options,
      members: { create: { userId: user.id, role: "OWNER" } },
    },
  })

  return { id: vendor.id, name: vendor.name }
}

export async function addVendorMember(
  vendorId: string,
  email: string,
  role: "OWNER" | "STAFF"
): Promise<void> {
  const user = await db().user.update({
    where: { email },
    data: { platformRole: "VENDOR" },
  })

  await db().vendorMember.create({ data: { userId: user.id, vendorId, role } })
}

export async function vendorPayoutState(vendorId: string) {
  const vendor = await db().vendor.findUniqueOrThrow({
    where: { id: vendorId },
    select: {
      stripeAccountId: true,
      stripeOnboardingComplete: true,
      stripeRequirementsDue: true,
    },
  })

  return vendor
}

/** Marks a vendor's payout setup complete, as the account.updated webhook would. */
export async function setVendorOnboarded(vendorId: string): Promise<void> {
  await db().vendor.update({
    where: { id: vendorId },
    data: { stripeOnboardingComplete: true },
  })
}

/**
 * A listing waiting for an admin decision, in a category of its own so the
 * queue can be found by its title. Returns the listing's id.
 */
export async function createPendingListing(
  vendorId: string,
  title: string
): Promise<string> {
  const suffix = randomUUID().slice(0, 8)
  const category = await db().category.create({
    data: {
      name: `E2E Cat ${suffix}`,
      slug: `e2e-cat-${suffix}`,
      type: "TIMED_SLOT",
    },
  })
  const listing = await db().listing.create({
    data: {
      vendorId,
      categoryId: category.id,
      title,
      slug: `e2e-listing-${suffix}`,
      description: "A walk for the e2e suite.",
      status: "PENDING_REVIEW",
    },
  })

  return listing.id
}

export async function listingStatus(listingId: string): Promise<string> {
  const listing = await db().listing.findUniqueOrThrow({
    where: { id: listingId },
    select: { status: true },
  })

  return listing.status
}

/**
 * A listing in the given status, with a slug the public pages can be reached
 * by. Returns both, so a spec can check visibility by URL and by id.
 */
export async function createListingWithStatus(
  vendorId: string,
  title: string,
  status: "PUBLISHED" | "DRAFT"
): Promise<{ id: string; slug: string }> {
  const suffix = randomUUID().slice(0, 8)
  const category = await db().category.create({
    data: {
      name: `E2E Public ${suffix}`,
      slug: `e2e-public-${suffix}`,
      type: "TIMED_SLOT",
    },
  })
  const listing = await db().listing.create({
    data: {
      vendorId,
      categoryId: category.id,
      title,
      slug: `e2e-public-listing-${suffix}`,
      description: "Visible on the public pages.",
      status,
      lat: 51.5033,
      lng: -0.1195,
      products: {
        create: {
          name: "Morning walk",
          basePrice: 1500,
          policy: { cancelWindowHours: 24, bookingCutoffHours: 2 },
        },
      },
    },
  })

  return { id: listing.id, slug: listing.slug }
}

/** A vendor's commission override in basis points, or null for the category defaults. */
export async function vendorCommission(
  vendorId: string
): Promise<number | null> {
  const vendor = await db().vendor.findUniqueOrThrow({
    where: { id: vendorId },
    select: { commissionBpsOverride: true },
  })

  return vendor.commissionBpsOverride
}

/** An open slot on a listing's first product, starting at the given time. */
export async function addOpenSlot(
  listingId: string,
  startAt: Date,
  remaining = 5
): Promise<string> {
  const product = await db().product.findFirstOrThrow({
    where: { listingId },
    select: { id: true },
  })
  const slot = await db().availability.create({
    data: {
      productId: product.id,
      startAt,
      endAt: new Date(startAt.getTime() + 60 * 60 * 1000),
      capacity: remaining,
      remaining,
    },
  })

  return slot.id
}

/** A confirmed booking, for an existing visitor, on a listing's product starting in a week. */
export async function addBookingForTourist(
  listingId: string,
  touristEmail: string
): Promise<string> {
  const product = await db().product.findFirstOrThrow({
    where: { listingId },
    select: { id: true, listing: { select: { vendorId: true } } },
  })
  const tourist = await db().user.findUniqueOrThrow({
    where: { email: touristEmail },
    select: { id: true },
  })
  const startAt = new Date(
    Date.now() +
      7 * 24 * 60 * 60 * 1000 +
      Math.floor(Math.random() * 1000) * 60 * 1000
  )
  const availability = await db().availability.create({
    data: {
      productId: product.id,
      startAt,
      endAt: new Date(startAt.getTime() + 3600000),
      capacity: 5,
      remaining: 4,
    },
  })
  const booking = await db().booking.create({
    data: {
      touristUserId: tourist.id,
      status: "CONFIRMED",
      total: 1500,
      items: {
        create: {
          productId: product.id,
          availabilityId: availability.id,
          vendorId: product.listing.vendorId,
          quantity: 1,
          unitPrice: 1500,
          subtotal: 1500,
          commissionAmount: 150,
          status: "CONFIRMED",
        },
      },
    },
  })

  return booking.id
}

/** A confirmed booking item on a listing's product, for a new tourist, starting in a week. */
export async function addConfirmedBookingItem(
  listingId: string
): Promise<string> {
  const suffix = randomUUID().slice(0, 8)
  const product = await db().product.findFirstOrThrow({
    where: { listingId },
    select: { id: true, listing: { select: { vendorId: true } } },
  })
  const startAt = new Date(
    Date.now() +
      7 * 24 * 60 * 60 * 1000 +
      Math.floor(Math.random() * 1000) * 60 * 1000
  )
  const availability = await db().availability.create({
    data: {
      productId: product.id,
      startAt,
      endAt: new Date(startAt.getTime() + 3600000),
      capacity: 5,
      remaining: 4,
    },
  })
  const tourist = await db().user.create({
    data: {
      email: `guest-${suffix}@example.com`,
      name: `Guest ${suffix}`,
      emailVerified: true,
      platformRole: "TOURIST",
    },
  })
  const booking = await db().booking.create({
    data: {
      touristUserId: tourist.id,
      status: "CONFIRMED",
      total: 1500,
      items: {
        create: {
          productId: product.id,
          availabilityId: availability.id,
          vendorId: product.listing.vendorId,
          quantity: 1,
          unitPrice: 1500,
          subtotal: 1500,
          commissionAmount: 150,
          status: "CONFIRMED",
        },
      },
    },
    include: { items: true },
  })

  return booking.items[0]!.id
}

export async function bookingItemStatus(itemId: string): Promise<string> {
  return (
    await db().bookingItem.findUniqueOrThrow({
      where: { id: itemId },
      select: { status: true },
    })
  ).status
}

/** The visitor's most recent booking (any status), by their email. */
export async function latestBookingFor(
  email: string
): Promise<{ id: string; status: string }> {
  return db().booking.findFirstOrThrow({
    where: { tourist: { email } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  })
}

/** The payments and transfers a booking produced, for money assertions (E2E-02). */
export async function moneyForBooking(bookingId: string) {
  const payments = await db().payment.findMany({
    where: { bookingId },
    select: { status: true, amount: true },
  })
  const items = await db().bookingItem.findMany({
    where: { bookingId },
    select: {
      vendorId: true,
      commissionAmount: true,
      subtotal: true,
      transfers: { select: { amount: true, status: true } },
    },
  })

  return {
    payments,
    items: items.map((i) => ({
      vendorId: i.vendorId,
      commissionAmount: i.commissionAmount,
      subtotal: i.subtotal,
      transfers: i.transfers,
    })),
  }
}

/** A succeeded payment for a booking, as Stripe would have recorded it (E10-S1-07). */
export async function paymentForBooking(
  bookingId: string,
  amount: number
): Promise<string> {
  const intentId = `pi_e2e_${bookingId.slice(0, 8)}`
  await db().payment.create({
    data: {
      bookingId,
      stripePaymentIntentId: intentId,
      amount,
      status: "succeeded",
      applicationFeeAmount: 0,
    },
  })

  return intentId
}

/** The refund on a booking's first item, for the refund journey's checks (E10-S1-07). */
export async function refundForBooking(bookingId: string) {
  const row = await db().refund.findFirstOrThrow({
    where: { bookingItem: { bookingId } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      amount: true,
      stripeRefundId: true,
    },
  })

  return row
}

/** The places still free on a listing's first slot (E3-S2-02). */
export async function remainingPlacesForListing(
  listingId: string
): Promise<number> {
  const product = await db().product.findFirstOrThrow({
    where: { listingId },
    select: { id: true },
  })
  const slot = await db().availability.findFirstOrThrow({
    where: { productId: product.id },
    orderBy: { startAt: "asc" },
    select: { remaining: true },
  })

  return slot.remaining
}

/** Marks a booking's places as fulfilled, as the vendor would after the visit (E3-S3-02). */
export async function fulfilBookingForTourist(
  bookingId: string
): Promise<void> {
  await db().bookingItem.updateMany({
    where: { bookingId },
    data: { status: "FULFILLED", fulfilledAt: new Date() },
  })
}

/** Approves every pending review of a listing, as an admin would (E9-S3). */
export async function approveReviewsForListing(
  listingId: string
): Promise<void> {
  await db().review.updateMany({
    where: { listingId, status: "PENDING" },
    data: { status: "APPROVED" },
  })
}

/** A pending review by a visitor on a listing, for the moderation journey (E9-S3-02). */
export async function pendingReviewFor(
  listingId: string,
  touristEmail: string,
  body: string
): Promise<string> {
  const user = await db().user.findUniqueOrThrow({
    where: { email: touristEmail },
  })
  const item = await db().bookingItem.findFirstOrThrow({
    where: { booking: { touristUserId: user.id }, product: { listingId } },
    select: { id: true, vendorId: true },
  })
  const review = await db().review.create({
    data: {
      bookingItemId: item.id,
      touristUserId: user.id,
      vendorId: item.vendorId,
      listingId,
      rating: 4,
      body,
      status: "PENDING",
    },
  })

  return review.id
}
