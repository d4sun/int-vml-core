"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import type { ActionState } from "@/lib/actions/result"
import type { SubmittedReview } from "@/lib/services/review"

type Action = (
  previous: ActionState<SubmittedReview> | null,
  formData: FormData
) => Promise<ActionState<SubmittedReview>>

/**
 * Reviews a fulfilled place (E3-S3-02). It is not shown to anyone until it is
 * approved; the visitor is told so.
 */
export function ReviewForm({
  bookingId,
  itemId,
  action,
}: {
  bookingId: string
  itemId: string
  action: Action
}) {
  const [state, formAction, pending] = useActionState(action, null)

  if (state?.status === "success") {
    return (
      <p role="status" className="mt-2 text-sm text-vml-ink">
        Thank you. Your review will show once it has been checked.
      </p>
    )
  }

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="itemId" value={itemId} />
      <div className="space-y-1">
        <label
          htmlFor={`rating-${itemId}`}
          className="text-sm font-medium text-vml-ink"
        >
          Your rating
        </label>
        <select
          id={`rating-${itemId}`}
          name="rating"
          defaultValue="5"
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm"
        >
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} of 5
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label
          htmlFor={`body-${itemId}`}
          className="text-sm font-medium text-vml-ink"
        >
          Your review (optional)
        </label>
        <textarea
          id={`body-${itemId}`}
          name="body"
          rows={3}
          maxLength={2000}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        You can review a place once. Reviews cannot be edited after posting.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          Post review
        </Button>
        {state?.status === "error" ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  )
}
