import type { PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { getApprovedReviews } from "@/lib/services/listing-reviews"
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

/** A listing with reviews of the given statuses and ratings. */
async function listingWith(
  reviews: { status: "PENDING" | "APPROVED" | "REJECTED"; rating: number }[]
) {
  n += 1
  const vendor = await prisma.vendor.create({
    data: { name: `LV${n}`, slug: `lv-${n}`, status: "APPROVED" },
  })
  const category = await prisma.category.create({
    data: { name: `LC${n}`, slug: `lc-${n}`, type: "TIMED_SLOT" },
  })
  const listing = await prisma.listing.create({
    data: {
      vendorId: vendor.id,
      categoryId: category.id,
      title: "L",
      slug: `ll-${n}`,
      status: "PUBLISHED",
    },
  })
  const product = await prisma.product.create({
    data: { listingId: listing.id, name: "P", basePrice: 1000, policy: {} },
  })
  for (const [i, r] of reviews.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `lr${n}-${i}@example.com`,
        name: `Visitor${i} Surname`,
        emailVerified: true,
        platformRole: "TOURIST",
      },
    })
    const startAt = new Date(Date.now() + (5 + i) * 24 * 3600 * 1000)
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
        touristUserId: user.id,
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
            status: "FULFILLED",
          },
        },
      },
      include: { items: true },
    })
    await prisma.review.create({
      data: {
        bookingItemId: booking.items[0]!.id,
        touristUserId: user.id,
        vendorId: vendor.id,
        listingId: listing.id,
        rating: r.rating,
        status: r.status,
      },
    })
  }

  return listing.id
}

describe("approved reviews on a listing (Postgres)", () => {
  it("shows only approved reviews, with their average and the first name only", async () => {
    const listingId = await listingWith([
      { status: "APPROVED", rating: 5 },
      { status: "APPROVED", rating: 4 },
      { status: "PENDING", rating: 1 },
      { status: "REJECTED", rating: 1 },
    ])

    const r = await getApprovedReviews(listingId, { db: prisma })

    expect(r.count).toBe(2)
    expect(r.average).toBe(4.5)
    expect(r.items.map((i) => i.rating).sort()).toEqual([4, 5])
    expect(r.items.every((i) => /^Visitor\d$/.test(i.author))).toBe(true)
  })

  it("a listing with only pending reviews shows none and no average", async () => {
    const listingId = await listingWith([{ status: "PENDING", rating: 2 }])

    const r = await getApprovedReviews(listingId, { db: prisma })

    expect(r).toMatchObject({ count: 0, average: null, items: [] })
  })
})
