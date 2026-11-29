"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import type { ActionState } from "@/lib/actions/result"
import type { CancelledItem } from "@/lib/services/cancel-booking"
import { formatPence } from "@/lib/money/format"

type Action = (
  previous: ActionState<CancelledItem> | null,
  formData: FormData
) => Promise<ActionState<CancelledItem>>

/**
 * Cancels one place. The refund share is shown first, so the visitor sees what
 * they will get back before they confirm (E3-S2-02).
 */
export function CancelItemForm({
  bookingId,
  itemId,
  refundPercent,
  subtotal,
  action,
}: {
  bookingId: string
  itemId: string
  refundPercent: number
  subtotal: number
  action: Action
}) {
  const [state, formAction, pending] = useActionState(action, null)
  const refund = Math.round((subtotal * refundPercent) / 100)

  return (
    <form action={formAction} className="mt-2 space-y-2">
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="itemId" value={itemId} />
      <p className="text-sm text-muted-foreground">
        Cancelling now refunds {formatPence(refund)} ({refundPercent}%).
      </p>
      <Button type="submit" variant="outline" disabled={pending}>
        Cancel this place
      </Button>
      {state?.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {state.message}
        </p>
      ) : null}
      {state?.status === "success" ? (
        <p role="status" className="text-sm text-vml-ink">
          Cancelled.{" "}
          {state.data.refundAmount > 0
            ? "Your refund is on its way."
            : "No refund applies."}
        </p>
      ) : null}
    </form>
  )
}
