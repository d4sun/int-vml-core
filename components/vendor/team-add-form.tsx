"use client"

import { useActionState } from "react"
import { TextField } from "@/components/auth/text-field"
import { Button } from "@/components/ui/button"
import type { ActionState } from "@/lib/actions/result"
import type { TeamMember } from "@/lib/services/vendor-team"

type Action = (
  previous: ActionState<TeamMember> | null,
  formData: FormData
) => Promise<ActionState<TeamMember>>

/** Adds an existing, verified account to the team as staff (E7-S1-02). */
export function TeamAddForm({
  vendorId,
  action,
}: {
  vendorId: string
  action: Action
}) {
  const [state, formAction, pending] = useActionState(action, null)
  const emailError =
    state?.status === "error" ? state.fieldErrors?.email?.[0] : undefined
  const formError =
    state?.status === "error" && !state.fieldErrors ? state.message : undefined

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="vendorId" value={vendorId} />
      <TextField
        id="team-email"
        name="email"
        label="Email of an existing account"
        inputMode="email"
        autoComplete="off"
        hint="The person must already have a verified VML account. They are added as staff."
        error={emailError}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          Add to team
        </Button>
        {formError ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {formError}
          </p>
        ) : null}
        {state?.status === "success" ? (
          <p role="status" className="text-sm text-vml-ink">
            Added {state.data.email} as staff.
          </p>
        ) : null}
      </div>
    </form>
  )
}
