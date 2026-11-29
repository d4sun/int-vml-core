import { z } from "zod"

/** An admin's decision on a pending review (E9-S3-01). Strict. */
export const moderateReviewSchema = z.strictObject({
  reviewId: z.string().trim().min(1, "Choose a review"),
  decision: z.enum(["APPROVE", "REJECT"], {
    message: "Choose approve or reject",
  }),
})

export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>
