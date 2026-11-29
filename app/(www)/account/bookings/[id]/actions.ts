"use server"

import { submitReview, type SubmittedReview } from "@/lib/services/review"

import { revalidatePath } from "next/cache"
import { runAction, type ActionState } from "@/lib/actions/result"
import {
  cancelBookingItem,
  type CancelledItem,
} from "@/lib/services/cancel-booking"

export async function cancelBookingItemAction(
  _previous: ActionState<CancelledItem> | null,
  formData: FormData
): Promise<ActionState<CancelledItem>> {
  const bookingId = formData.get("bookingId")

  const result = await runAction(() =>
    cancelBookingItem(String(formData.get("itemId") ?? ""))
  )

  if (typeof bookingId === "string") {
    revalidatePath(`/account/bookings/${bookingId}`)
    revalidatePath("/account/bookings")
  }

  return result
}

export async function submitReviewAction(
  _previous: ActionState<SubmittedReview> | null,
  formData: FormData
): Promise<ActionState<SubmittedReview>> {
  const bookingId = formData.get("bookingId")
  const rating = Number(formData.get("rating"))
  const body = formData.get("body")

  const result = await runAction(() =>
    submitReview({
      bookingItemId: String(formData.get("itemId") ?? ""),
      rating,
      ...(typeof body === "string" ? { body } : {}),
    })
  )

  if (typeof bookingId === "string") {
    revalidatePath(`/account/bookings/${bookingId}`)
  }

  return result
}
