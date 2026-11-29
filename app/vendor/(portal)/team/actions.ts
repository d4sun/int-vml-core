"use server"

import { revalidatePath } from "next/cache"
import { runAction, type ActionState } from "@/lib/actions/result"
import {
  addStaff,
  removeStaff,
  type TeamMember,
} from "@/lib/services/vendor-team"

export async function addStaffAction(
  _previous: ActionState<TeamMember> | null,
  formData: FormData
): Promise<ActionState<TeamMember>> {
  const vendorId = formData.get("vendorId")

  const result = await runAction(() =>
    addStaff({ vendorId, email: formData.get("email") })
  )

  if (result.status === "success" && typeof vendorId === "string") {
    revalidatePath("/vendor/team")
  }

  return result
}

export async function removeStaffAction(formData: FormData): Promise<void> {
  const vendorId = formData.get("vendorId")

  await runAction(() =>
    removeStaff({ vendorId, userId: formData.get("userId") })
  )

  revalidatePath("/vendor/team")
}
