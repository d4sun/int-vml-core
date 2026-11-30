import type { PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { ConflictError, NotFoundError } from "@/lib/errors"
import { cancelBookingItem } from "@/lib/services/cancel-booking"
import { getMyBooking } from "@/lib/services/my-bookings"
import { FakeStripe } from "@/lib/stripe/fake"
import { refundUpdatedHandler } from "@/lib/webhooks/refund-updated"
import {
  RecordingTransactionalQueue,
  TEST_APP_URL,
} from "../helpers/recording-transactional-queue"
import { handleStripeWebhook } from "@/lib/webhooks/stripe"
import { createTestPrismaClient, truncatePublicSchema } from "../helpers/db"

let prisma: PrismaClient
let stripe: FakeStripe
let n = 0
const DAY = 24 * 60 * 60 * 1000

beforeAll(() => {
  prisma = createTestPrismaClient()
})
afterAll(async () => {
  await prisma.$disconnect()
})
beforeEach(async () => {
  await truncatePublicSchema(prisma)
  stripe = new FakeStripe()
})

const session = (id: string, email: string) => async () => ({
  user: { id, email, name: "T", emailVerified: true, platformRole: "TOURIST" },
})

type Fixture = {
  touristId: string
  email: string
  itemId: string
  bookingId: string
  availabilityId: string
  intentId: string
}

/**
 * One confirmed item (subtotal 1000, commission 100) starting `daysAhead` from
 * now, with a succeeded payment and the slot at capacity 5 with 4 remaining.
 */
async function bookedItem(opts: {
  daysAhead: number
  policy?: unknown
  status?: "CONFIRMED" | "FULFILLED"
  visitor?: string
}): Promise<Fixture> {
  n += 1
  const user = await prisma.user.create({
    data: {
      email: `c${n}@example.com`,
      name: "C",
      emailVerified: true,
      platformRole: "TOURIST",
    },
  })
  const vendor = await prisma.vendor.create({
    data: {
      name: `CV${n}`,
      slug: `cv-${n}`,
      status: "APPROVED",
      stripeAccountId: `acct_cv${n}`,
    },
  })
  const category = await prisma.category.create({
    data: { name: `CC${n}`, slug: `cc-${n}`, type: "TIMED_SLOT" },
  })
  const listing = await prisma.listing.create({
    data: {
      vendorId: vendor.id,
      categoryId: category.id,
      title: "Walk",
      slug: `cl-${n}`,
      status: "PUBLISHED",
    },
  })
  const product = await prisma.product.create({
    data: {
      listingId: listing.id,
      name: "Slot",
      basePrice: 1000,
      policy: (opts.policy ?? {
        cancelWindowHours: 24,
        bookingCutoffHours: 2,
      }) as object,
    },
  })
  const startAt = new Date(Date.now() + opts.daysAhead * DAY)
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
          status: opts.status ?? "CONFIRMED",
        },
      },
    },
    include: { items: true },
  })
  const intentId = `pi_cancel_${booking.id.slice(0, 8)}`
  await prisma.payment.create({
    data: {
      bookingId: booking.id,
      stripePaymentIntentId: intentId,
      amount: 1000,
      status: "succeeded",
      applicationFeeAmount: 100,
    },
  })

  return {
    touristId: user.id,
    email: user.email,
    itemId: booking.items[0]!.id,
    bookingId: booking.id,
    availabilityId: avail.id,
    intentId,
  }
}

const remainingOf = async (availabilityId: string) =>
  (
    await prisma.availability.findUniqueOrThrow({
      where: { id: availabilityId },
    })
  ).remaining

describe("cancelling a booking item (Postgres, fake Stripe)", () => {
  it("within the window: the item is cancelled, its place goes back once, and the full refund is sent (TC-E3S2-01)", async () => {
    const b = await bookedItem({ daysAhead: 5 })

    const result = await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    })

    expect(result).toMatchObject({ refundPercent: 100, refundAmount: 1000 })
    expect(result.settlement?.outcome).toBe("refunded")
    expect(
      (await prisma.bookingItem.findUniqueOrThrow({ where: { id: b.itemId } }))
        .status
    ).toBe("CANCELLED")
    expect(await remainingOf(b.availabilityId)).toBe(5)
    expect(
      stripe.calls.filter((c) => c.method === "createRefund")
    ).toHaveLength(1)
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: b.bookingId } }))
        .status
    ).toBe("CANCELLED")
  })

  it("outside the window: refused, and nothing changes (TC-E3S2-02)", async () => {
    const b = await bookedItem({ daysAhead: 0.5 })

    const error = await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ConflictError)
    expect((error as ConflictError).details).toMatchObject({
      reason: "WINDOW_CLOSED",
    })
    expect(
      (await prisma.bookingItem.findUniqueOrThrow({ where: { id: b.itemId } }))
        .status
    ).toBe("CONFIRMED")
    expect(await remainingOf(b.availabilityId)).toBe(4)
    expect(await prisma.refund.count()).toBe(0)
  })

  it("a fulfilled item cannot be cancelled (TC-E3S2-03)", async () => {
    const b = await bookedItem({ daysAhead: 5, status: "FULFILLED" })

    const error = await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    }).catch((e: unknown) => e)

    expect((error as ConflictError).details).toMatchObject({
      reason: "FULFILLED",
    })
    expect(stripe.calls).toHaveLength(0)
  })

  it("another visitor's item is not found", async () => {
    const b = await bookedItem({ daysAhead: 5 })
    const other = await bookedItem({ daysAhead: 5 })

    await expect(
      cancelBookingItem(b.itemId, {
        session: session(other.touristId, other.email),
        db: prisma,
        stripe,
      })
    ).rejects.toThrow(NotFoundError)
  })

  it("the refund follows the policy tiers: 50% refunds half, and a tier of 0% records no refund", async () => {
    const half = await bookedItem({
      daysAhead: 5,
      policy: {
        cancelWindowHours: 24,
        refundTiers: [{ minDaysBefore: 3, refundPercent: 50 }],
      },
    })
    const none = await bookedItem({
      daysAhead: 5,
      policy: {
        cancelWindowHours: 24,
        refundTiers: [{ minDaysBefore: 7, refundPercent: 100 }],
      },
    })

    const a = await cancelBookingItem(half.itemId, {
      session: session(half.touristId, half.email),
      db: prisma,
      stripe,
    })
    const b = await cancelBookingItem(none.itemId, {
      session: session(none.touristId, none.email),
      db: prisma,
      stripe,
    })

    expect(a).toMatchObject({ refundPercent: 50, refundAmount: 500 })
    expect(b).toMatchObject({
      refundPercent: 0,
      refundAmount: 0,
      refundId: null,
    })
    expect(await remainingOf(none.availabilityId)).toBe(5)
  })

  it("an item cannot be cancelled twice", async () => {
    const b = await bookedItem({ daysAhead: 5 })
    await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    })

    const error = await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    }).catch((e: unknown) => e)

    expect((error as ConflictError).details).toMatchObject({
      reason: "NOT_CANCELLABLE",
    })
    expect(await remainingOf(b.availabilityId)).toBe(5)
  })

  it("the refund's confirmation does not give the place back a second time", async () => {
    const b = await bookedItem({ daysAhead: 5 })
    const result = await cancelBookingItem(b.itemId, {
      session: session(b.touristId, b.email),
      db: prisma,
      stripe,
    })
    const refund = await prisma.refund.findUniqueOrThrow({
      where: { id: result.refundId! },
    })
    const ev = stripe.signedEvent({
      id: "evt_cancel_refund",
      type: "refund.updated",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: refund.stripeRefundId,
          status: "succeeded",
          amount: 1000,
          metadata: { refundId: refund.id },
        },
      },
    })

    await handleStripeWebhook(ev.rawBody, ev.signature, {
      stripe,
      db: prisma,
      handlers: {
        "refund.updated": refundUpdatedHandler({
          emailQueue: new RecordingTransactionalQueue(),
          appUrl: TEST_APP_URL,
        }),
      },
      logger: { error() {} },
    })

    expect(
      (await prisma.refund.findUniqueOrThrow({ where: { id: refund.id } }))
        .status
    ).toBe("succeeded")
    expect(await remainingOf(b.availabilityId)).toBe(5)
  })
})

describe("the visitor's booking shows the real refund share (E3-S2-02)", () => {
  it("uses the product's tiers, not the default, for the cancel offer", async () => {
    const b = await bookedItem({
      daysAhead: 5,
      policy: {
        cancelWindowHours: 24,
        refundTiers: [{ minDaysBefore: 3, refundPercent: 40 }],
      },
    })

    const booking = await getMyBooking(b.bookingId, {
      session: session(b.touristId, b.email),
      db: prisma,
    })

    expect(booking.items[0]!.cancelOffer).toEqual({ refundPercent: 40 })
  })
})
