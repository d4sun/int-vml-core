"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import type { ActionState } from "@/lib/actions/result"

type Decided = { id: string; status: "APPROVED" | "REJECTED" }

type Action = (
  previous: ActionState<Decided> | null,
  formData: FormData
) => Promise<ActionState<Decided>>

/** Approve or reject one pending review (E9-S3-02). */
export function ReviewDecisionForm({
  reviewId,
  action,
}: {
  reviewId: string
  action: Action
}) {
  const [state, formAction, pending] = useActionState(action, null)

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="reviewId" value={reviewId} />
      <Button type="submit" name="decision" value="APPROVE" disabled={pending}>
        Approve
      </Button>
      <Button
        type="submit"
        name="decision"
        value="REJECT"
        variant="outline"
        disabled={pending}
      >
        Reject
      </Button>
      {state?.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  )
}
