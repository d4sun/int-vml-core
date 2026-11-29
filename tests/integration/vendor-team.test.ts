import type { PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { prismaAuthDatabase } from "@/lib/auth/config"
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors"
import { addStaff, listTeam, removeStaff } from "@/lib/services/vendor-team"
import { setSlotClosed } from "@/lib/services/slot"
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

/** A verified account, with a role on the platform. */
async function person(name: string) {
  n += 1
  const { email, password } = await h.registerVerified()
  const user = await prisma.user.update({
    where: { email },
    data: { platformRole: "VENDOR", name: `${name} ${n}` },
  })

  return { id: user.id, email, session: await h.sessionFor(email, password) }
}

/** An approved vendor with an owner and one open slot. */
async function vendorWithSlot() {
  n += 1
  const owner = await person("Owner")
  const vendor = await prisma.vendor.create({
    data: {
      name: `TV${n}`,
      slug: `tv-${n}`,
      status: "APPROVED",
      stripeOnboardingComplete: true,
      stripeAccountId: `acct_tv${n}`,
    },
  })
  await prisma.vendorMember.create({
    data: { userId: owner.id, vendorId: vendor.id, role: "OWNER" },
  })
  const category = await prisma.category.create({
    data: { name: `TC${n}`, slug: `tc-${n}`, type: "TIMED_SLOT" },
  })
  const listing = await prisma.listing.create({
    data: {
      vendorId: vendor.id,
      categoryId: category.id,
      title: "T",
      slug: `tl-${n}`,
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
  const startAt = new Date(Date.now() + 7 * 24 * 3600 * 1000)
  const slot = await prisma.availability.create({
    data: {
      productId: product.id,
      startAt,
      endAt: new Date(startAt.getTime() + 3600000),
      capacity: 5,
      remaining: 5,
    },
  })

  return { owner, vendorId: vendor.id, slotId: slot.id }
}

describe("the vendor's team (Postgres)", () => {
  it("an owner adds an existing account as staff (TC-E7S1-01)", async () => {
    const v = await vendorWithSlot()
    const staff = await person("Staff")

    const added = await addStaff(
      { vendorId: v.vendorId, email: staff.email },
      { session: v.owner.session, db: prisma }
    )

    expect(added).toMatchObject({ userId: staff.id, role: "STAFF" })
    // A tourist added to the team can now reach the vendor area.
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: staff.id } }))
        .platformRole
    ).toBe("VENDOR")
    expect(
      await prisma.vendorMember.findUniqueOrThrow({
        where: { userId_vendorId: { userId: staff.id, vendorId: v.vendorId } },
      })
    ).toMatchObject({ role: "STAFF" })
    expect(
      await prisma.auditLog.count({ where: { action: "vendor.staff_added" } })
    ).toBe(1)
  })

  it("staff cannot add or remove team members (TC-E7S1-02)", async () => {
    const v = await vendorWithSlot()
    const staff = await person("Staff")
    await addStaff(
      { vendorId: v.vendorId, email: staff.email },
      { session: v.owner.session, db: prisma }
    )
    const other = await person("Other")

    await expect(
      addStaff(
        { vendorId: v.vendorId, email: other.email },
        { session: staff.session, db: prisma }
      )
    ).rejects.toThrow(ForbiddenError)
    await expect(
      listTeam({ vendorId: v.vendorId }, { session: staff.session, db: prisma })
    ).rejects.toThrow(ForbiddenError)
    await expect(
      removeStaff(
        { vendorId: v.vendorId, userId: staff.id },
        { session: staff.session, db: prisma }
      )
    ).rejects.toThrow(ForbiddenError)
  })

  it("staff may edit availability (TC-E7S1-03)", async () => {
    const v = await vendorWithSlot()
    const staff = await person("Staff")
    await addStaff(
      { vendorId: v.vendorId, email: staff.email },
      { session: v.owner.session, db: prisma }
    )

    const slot = await setSlotClosed(
      { id: v.slotId, closed: true },
      { session: staff.session, db: prisma }
    )

    expect(slot).toMatchObject({ closed: true })
  })

  it("an account that is already on the team is a conflict, and an unverified email is not found", async () => {
    const v = await vendorWithSlot()
    const staff = await person("Staff")
    await addStaff(
      { vendorId: v.vendorId, email: staff.email },
      { session: v.owner.session, db: prisma }
    )

    await expect(
      addStaff(
        { vendorId: v.vendorId, email: staff.email },
        { session: v.owner.session, db: prisma }
      )
    ).rejects.toThrow(ConflictError)
    await expect(
      addStaff(
        { vendorId: v.vendorId, email: "nobody@example.com" },
        { session: v.owner.session, db: prisma }
      )
    ).rejects.toThrow(NotFoundError)
  })

  it("an owner removes staff, but an owner cannot be removed from the team here", async () => {
    const v = await vendorWithSlot()
    const staff = await person("Staff")
    await addStaff(
      { vendorId: v.vendorId, email: staff.email },
      { session: v.owner.session, db: prisma }
    )

    await removeStaff(
      { vendorId: v.vendorId, userId: staff.id },
      { session: v.owner.session, db: prisma }
    )
    expect(
      await prisma.vendorMember.count({ where: { userId: staff.id } })
    ).toBe(0)

    await expect(
      removeStaff(
        { vendorId: v.vendorId, userId: v.owner.id },
        { session: v.owner.session, db: prisma }
      )
    ).rejects.toThrow(ForbiddenError)
  })
})
