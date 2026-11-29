"use server"

import { revalidatePath } from "next/cache"
import { runAction, type ActionState } from "@/lib/actions/result"
import { moderateReview } from "@/lib/services/review-moderation"

export async function moderateReviewAction(
  _previous: ActionState<{
    id: string
    status: "APPROVED" | "REJECTED"
  }> | null,
  formData: FormData
): Promise<ActionState<{ id: string; status: "APPROVED" | "REJECTED" }>> {
  const result = await runAction(() =>
    moderateReview({
      reviewId: String(formData.get("reviewId") ?? ""),
      decision: formData.get("decision"),
    })
  )

  if (result.status === "success") revalidatePath("/admin/reviews")

  return result
}
