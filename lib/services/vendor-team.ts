import type { PrismaClient, VendorRole } from "@prisma/client"
import { toNormalizedError } from "@/lib/actions/result"
import {
  prismaMembershipStore,
  requireVendorMember,
  type SessionSource,
} from "@/lib/auth/guards"
import { rolesFor } from "@/lib/auth/vendor-permissions"
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors"
import { audit } from "@/lib/services/audit"
import { addStaffSchema, removeStaffSchema } from "@/lib/validation/vendor-team"

export type TeamMember = {
  userId: string
  name: string
  email: string
  role: VendorRole
}

export type TeamDeps = {
  session?: SessionSource
  db?: Pick<PrismaClient, "vendorMember" | "user" | "auditLog" | "$transaction">
}

async function resolve(deps: TeamDeps) {
  const db = deps.db ?? ((await import("@/lib/prisma")).prisma as PrismaClient)

  return { db, memberships: prismaMembershipStore(db) }
}

/** The vendor's team. Owner only (E7-S1-01). */
export async function listTeam(
  input: { vendorId: string },
  deps: TeamDeps = {}
): Promise<TeamMember[]> {
  const { db, memberships } = await resolve(deps)
  await requireVendorMember(input.vendorId, rolesFor("manageTeam"), {
    session: deps.session,
    memberships,
  })

  const rows = await db.vendorMember.findMany({
    where: { vendorId: input.vendorId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
  })

  return rows.map((r) => ({
    userId: r.user.id,
    name: r.user.name,
    email: r.user.email,
    role: r.role,
  }))
}

/**
 * Adds an existing account to the vendor as STAFF (E7-S1-01). Owner only.
 * The account must already exist and be verified; nobody is added by email
 * alone. Adding someone who is already a member is a conflict.
 */
export async function addStaff(
  input: unknown,
  deps: TeamDeps = {}
): Promise<TeamMember> {
  const parsed = addStaffSchema.safeParse(input)

  if (!parsed.success) throw toNormalizedError(parsed.error)

  const { db, memberships } = await resolve(deps)
  const actor = await requireVendorMember(
    parsed.data.vendorId,
    rolesFor("manageTeam"),
    {
      session: deps.session,
      memberships,
    }
  )

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      platformRole: true,
    },
  })

  if (!user || !user.emailVerified) {
    throw new NotFoundError("No verified account has that email address")
  }

  if (await memberships.findMembership(user.id, parsed.data.vendorId)) {
    throw new ConflictError("That person is already on the team.", {
      details: { reason: "ALREADY_MEMBER" },
    })
  }

  return db.$transaction(async (tx) => {
    // The vendor area is open to VENDOR accounts only; a tourist added to a team
    // becomes one. Other platform roles (admin) are left as they are.
    if (user.platformRole === "TOURIST") {
      await tx.user.update({
        where: { id: user.id },
        data: { platformRole: "VENDOR" },
      })
    }

    await tx.vendorMember.create({
      data: { userId: user.id, vendorId: parsed.data.vendorId, role: "STAFF" },
    })

    await audit.record(tx as PrismaClient, {
      actorId: actor.id,
      action: "vendor.staff_added",
      entityType: "Vendor",
      entityId: parsed.data.vendorId,
      meta: { userId: user.id },
    })

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: "STAFF" as const,
    }
  })
}

/**
 * Removes a staff member (E7-S1-01). Owner only. Owners are not removed by
 * this path, so a vendor cannot end up with no owner from here.
 */
export async function removeStaff(
  input: unknown,
  deps: TeamDeps = {}
): Promise<void> {
  const parsed = removeStaffSchema.safeParse(input)

  if (!parsed.success) throw toNormalizedError(parsed.error)

  const { db, memberships } = await resolve(deps)
  const actor = await requireVendorMember(
    parsed.data.vendorId,
    rolesFor("manageTeam"),
    {
      session: deps.session,
      memberships,
    }
  )

  const target = await memberships.findMembership(
    parsed.data.userId,
    parsed.data.vendorId
  )

  if (!target) throw new NotFoundError("That person is not on the team")

  if (target.role === "OWNER") {
    throw new ForbiddenError("An owner cannot be removed from the team here.", {
      details: { reason: "OWNER" },
    })
  }

  await db.$transaction(async (tx) => {
    await tx.vendorMember.delete({
      where: {
        userId_vendorId: {
          userId: parsed.data.userId,
          vendorId: parsed.data.vendorId,
        },
      },
    })

    await audit.record(tx as PrismaClient, {
      actorId: actor.id,
      action: "vendor.staff_removed",
      entityType: "Vendor",
      entityId: parsed.data.vendorId,
      meta: { userId: parsed.data.userId },
    })
  })
}
