"use server"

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
