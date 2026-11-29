import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SurfaceShell } from "@/components/surface-shell"
import { TeamAddForm } from "@/components/vendor/team-add-form"
import { enforceSurface } from "@/lib/auth/enforce-surface"
import { ForbiddenError } from "@/lib/errors"
import { getVendorContext } from "@/lib/services/listing"
import { listTeam, type TeamMember } from "@/lib/services/vendor-team"
import { addStaffAction, removeStaffAction } from "./actions"

export const metadata: Metadata = { title: "Team" }

export default async function VendorTeamPage() {
  await enforceSurface("vendor", "/vendor/team")

  const context = await getVendorContext()

  if (!context) notFound()

  let members: TeamMember[] | null = null

  try {
    members = await listTeam({ vendorId: context.vendor.id })
  } catch (error) {
    if (!(error instanceof ForbiddenError)) throw error
  }

  if (!members) {
    return (
      <SurfaceShell eyebrow="Vendor" title="Team">
        <p className="text-sm text-muted-foreground">
          Only the owner of this vendor can manage the team.
        </p>
      </SurfaceShell>
    )
  }

  return (
    <SurfaceShell eyebrow="Vendor" title="Team">
      <section
        aria-labelledby="members"
        className="rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="members" className="text-lg font-bold text-vml-ink">
          Members
        </h2>
        <ul className="mt-4 divide-y divide-border text-sm">
          {members.map((m) => (
            <li
              key={m.userId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span>
                <span className="font-medium text-vml-ink">{m.name}</span>{" "}
                <span className="text-muted-foreground">{m.email}</span>{" "}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                  {m.role.toLowerCase()}
                </span>
              </span>
              {m.role === "STAFF" ? (
                <form action={removeStaffAction}>
                  <input
                    type="hidden"
                    name="vendorId"
                    value={context.vendor.id}
                  />
                  <input type="hidden" name="userId" value={m.userId} />
                  <button
                    type="submit"
                    className="rounded-lg border border-border px-3 py-1 text-sm"
                  >
                    Remove {m.name}
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="add"
        className="mt-6 rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="add" className="text-lg font-bold text-vml-ink">
          Add a staff member
        </h2>
        <div className="mt-4">
          <TeamAddForm vendorId={context.vendor.id} action={addStaffAction} />
        </div>
      </section>
    </SurfaceShell>
  )
}
