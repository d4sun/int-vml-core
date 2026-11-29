import type { PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors"
import { submitReview } from "@/lib/services/review"
import { createTestPrismaClient, truncatePublicSchema } from "../helpers/db"

let prisma: PrismaClient
let n = 0

beforeAll(() => {
  prisma = createTestPrismaClient()
})
afterAll(async () => {
  await prisma.$disconnect()
})
beforeEach(async () => {
  await truncatePublicSchema(prisma)
})

const session = (id: string, email: string) => async () => ({
  user: { id, email, name: "R", emailVerified: true, platformRole: "TOURIST" },
})

/** A visitor's booking item in the given status. */
async function item(status: "CONFIRMED" | "FULFILLED", owner?: string) {
  n += 1
  const user = await prisma.user.create({
    data: {
      email: `r${n}@example.com`,
      name: "R",
      emailVerified: true,
      platformRole: "TOURIST",
    },
  })
  const vendor = await prisma.vendor.create({
    data: { name: `RV${n}`, slug: `rv-${n}`, status: "APPROVED" },
  })
  const category = await prisma.category.create({
    data: { name: `RC${n}`, slug: `rc-${n}`, type: "TIMED_SLOT" },
  })
  const listing = await prisma.listing.create({
    data: {
      vendorId: vendor.id,
      categoryId: category.id,
      title: "R",
      slug: `rl-${n}`,
      status: "PUBLISHED",
    },
  })
  const product = await prisma.product.create({
    data: {
      listingId: listing.id,
      name: "P",
      basePrice: 1000,
      policy: { cancelWindowHours: 24, bookingCutoffHours: 2 },
    },
  })
  const startAt = new Date(Date.now() - 2 * 24 * 3600 * 1000)
  const avail = await prisma.availability.create({
    data: {
      productId: product.id,
      startAt,
      endAt: new Date(startAt.getTime() + 3600000),
      capacity: 5,
      remaining: 4,
    },
  })
  const booking = await prisma.booking.create({
    data: {
      touristUserId: owner ?? user.id,
      status: "CONFIRMED",
      total: 1000,
      items: {
        create: {
          productId: product.id,
          availabilityId: avail.id,
          vendorId: vendor.id,
          quantity: 1,
          unitPrice: 1000,
          subtotal: 1000,
          commissionAmount: 100,
          status,
        },
      },
    },
    include: { items: true },
  })

  return {
    itemId: booking.items[0]!.id,
    userId: user.id,
    email: user.email,
    listingId: listing.id,
  }
}

describe("submitting a review (Postgres)", () => {
  it("a visitor reviews a fulfilled place of theirs: the review is PENDING until approved (TC-E3S3-01)", async () => {
    const b = await item("FULFILLED")

    const r = await submitReview(
      { bookingItemId: b.itemId, rating: 5, body: "Great walk" },
      { session: session(b.userId, b.email), db: prisma }
    )

    expect(r).toMatchObject({ rating: 5, status: "PENDING" })
    const row = await prisma.review.findUniqueOrThrow({ where: { id: r.id } })
    expect(row).toMatchObject({
      status: "PENDING",
      listingId: b.listingId,
      touristUserId: b.userId,
    })
    expect(
      await prisma.auditLog.count({ where: { action: "review.submitted" } })
    ).toBe(1)
  })

  it("someone else's booking is not found (TC-E3S3-02)", async () => {
    const mine = await item("FULFILLED")
    const theirs = await item("FULFILLED")

    await expect(
      submitReview(
        { bookingItemId: theirs.itemId, rating: 4 },
        { session: session(mine.userId, mine.email), db: prisma }
      )
    ).rejects.toThrow(NotFoundError)
    expect(await prisma.review.count()).toBe(0)
  })

  it("a second review of the same place is refused (TC-E3S3-03)", async () => {
    const b = await item("FULFILLED")
    await submitReview(
      { bookingItemId: b.itemId, rating: 3 },
      { session: session(b.userId, b.email), db: prisma }
    )

    const error = await submitReview(
      { bookingItemId: b.itemId, rating: 5 },
      { session: session(b.userId, b.email), db: prisma }
    ).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ConflictError)
    expect((error as ConflictError).details).toMatchObject({
      reason: "ALREADY_REVIEWED",
    })
    expect(await prisma.review.count()).toBe(1)
  })

  it("a rating outside 1 to 5 is refused before anything is written (TC-E3S3-04)", async () => {
    const b = await item("FULFILLED")

    await expect(
      submitReview(
        { bookingItemId: b.itemId, rating: 6 },
        { session: session(b.userId, b.email), db: prisma }
      )
    ).rejects.toThrow(ValidationError)
    expect(await prisma.review.count()).toBe(0)
  })

  it("a place that was not taken cannot be reviewed", async () => {
    const b = await item("CONFIRMED")

    const error = await submitReview(
      { bookingItemId: b.itemId, rating: 4 },
      { session: session(b.userId, b.email), db: prisma }
    ).catch((e: unknown) => e)

    expect((error as ConflictError).details).toMatchObject({
      reason: "NOT_FULFILLED",
    })
    expect(await prisma.review.count()).toBe(0)
  })
})
