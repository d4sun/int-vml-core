import type { PlatformRole, PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { prismaAuthDatabase } from "@/lib/auth/config"
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors"
import {
  listPendingReviews,
  moderateReview,
} from "@/lib/services/review-moderation"
import { createTestPrismaClient, truncatePublicSchema } from "../helpers/db"
import { makeHarness, type AuthHarness } from "../helpers/auth-harness"

let prisma: PrismaClient
let h: AuthHarness
let n = 0

beforeAll(() => {
  prisma = createTestPrismaClient()
})
afterAll(async () => {
  await prisma.$disconnect()
})
beforeEach(async () => {
  await truncatePublicSchema(prisma)
  h = makeHarness({ database: prismaAuthDatabase(prisma) })
})

async function account(platformRole: PlatformRole, name: string) {
  const { email, password } = await h.registerVerified()
  await prisma.user.update({ where: { email }, data: { platformRole, name } })

  return { session: await h.sessionFor(email, password) }
}

/** A pending review, created at `at`. */
async function pendingReview(at: Date) {
  n += 1
  const user = await prisma.user.create({
    data: {
      email: `m${n}@example.com`,
      name: `Visitor ${n}`,
      emailVerified: true,
      platformRole: "TOURIST",
    },
  })
  const vendor = await prisma.vendor.create({
    data: { name: `MV${n}`, slug: `mv-${n}`, status: "APPROVED" },
  })
  const category = await prisma.category.create({
    data: { name: `MC${n}`, slug: `mc-${n}`, type: "TIMED_SLOT" },
  })
  const listing = await prisma.listing.create({
    data: {
      vendorId: vendor.id,
      categoryId: category.id,
      title: `Walk ${n}`,
      slug: `ml-${n}`,
      status: "PUBLISHED",
    },
  })
  const product = await prisma.product.create({
    data: { listingId: listing.id, name: "P", basePrice: 1000, policy: {} },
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
  const review = await prisma.review.create({
    data: {
      bookingItemId: booking.items[0]!.id,
      touristUserId: user.id,
      vendorId: vendor.id,
      listingId: listing.id,
      rating: 4,
      body: "Nice",
      status: "PENDING",
      createdAt: at,
    },
  })

  return review.id
}

describe("moderating reviews (Postgres)", () => {
  it("the queue lists pending reviews, oldest first, for admins only", async () => {
    const admin = await account("ADMIN", "Admin")
    const tourist = await account("TOURIST", "Tourist")
    const newer = await pendingReview(new Date(Date.UTC(2026, 10, 20)))
    const older = await pendingReview(new Date(Date.UTC(2026, 10, 10)))

    const queue = await listPendingReviews({
      session: admin.session,
      db: prisma,
    })

    expect(queue.map((r) => r.id)).toEqual([older, newer])
    await expect(
      listPendingReviews({ session: tourist.session, db: prisma })
    ).rejects.toThrow(ForbiddenError)
  })

  it("an admin approves a review: it is APPROVED and the decision is audited", async () => {
    const admin = await account("ADMIN", "Admin")
    const id = await pendingReview(new Date())

    const r = await moderateReview(
      { reviewId: id, decision: "APPROVE" },
      { session: admin.session, db: prisma }
    )

    expect(r).toEqual({ id, status: "APPROVED" })
    expect(
      (await prisma.review.findUniqueOrThrow({ where: { id } })).status
    ).toBe("APPROVED")
    expect(
      await prisma.auditLog.count({
        where: { action: "review.approved", entityId: id },
      })
    ).toBe(1)
  })

  it("an admin rejects a review: it is REJECTED and never shown", async () => {
    const admin = await account("ADMIN", "Admin")
    const id = await pendingReview(new Date())

    await moderateReview(
      { reviewId: id, decision: "REJECT" },
      { session: admin.session, db: prisma }
    )

    expect(
      (await prisma.review.findUniqueOrThrow({ where: { id } })).status
    ).toBe("REJECTED")
    expect(
      await prisma.auditLog.count({ where: { action: "review.rejected" } })
    ).toBe(1)
  })

  it("a decided review cannot be decided again, so an approval is not flipped silently", async () => {
    const admin = await account("ADMIN", "Admin")
    const id = await pendingReview(new Date())
    await moderateReview(
      { reviewId: id, decision: "APPROVE" },
      { session: admin.session, db: prisma }
    )

    const error = await moderateReview(
      { reviewId: id, decision: "REJECT" },
      { session: admin.session, db: prisma }
    ).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ConflictError)
    expect(
      (await prisma.review.findUniqueOrThrow({ where: { id } })).status
    ).toBe("APPROVED")
  })

  it("a tourist cannot decide, an unknown review is not found, and an unknown decision is refused", async () => {
    const admin = await account("ADMIN", "Admin")
    const tourist = await account("TOURIST", "Tourist")
    const id = await pendingReview(new Date())

    await expect(
      moderateReview(
        { reviewId: id, decision: "APPROVE" },
        { session: tourist.session, db: prisma }
      )
    ).rejects.toThrow(ForbiddenError)
    await expect(
      moderateReview(
        {
          reviewId: "00000000-0000-4000-8000-000000000000",
          decision: "APPROVE",
        },
        { session: admin.session, db: prisma }
      )
    ).rejects.toThrow(NotFoundError)
    await expect(
      moderateReview(
        { reviewId: id, decision: "MAYBE" },
        { session: admin.session, db: prisma }
      )
    ).rejects.toThrow(ValidationError)
    expect(
      (await prisma.review.findUniqueOrThrow({ where: { id } })).status
    ).toBe("PENDING")
  })
})
