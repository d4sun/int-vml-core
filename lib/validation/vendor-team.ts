import { z } from "zod"

/** Adding an existing account to a vendor's team as staff (E7-S1-01). Strict. */
export const addStaffSchema = z.strictObject({
  vendorId: z.string().trim().min(1, "Choose a vendor"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
})

/** Removing a staff member from a vendor's team. Strict. */
export const removeStaffSchema = z.strictObject({
  vendorId: z.string().trim().min(1, "Choose a vendor"),
  userId: z.string().trim().min(1, "Choose a team member"),
})

export type AddStaffInput = z.infer<typeof addStaffSchema>
export type RemoveStaffInput = z.infer<typeof removeStaffSchema>
