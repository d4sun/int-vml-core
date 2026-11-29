import { z } from "zod"

/**
 * A visitor's review of one fulfilled booking item (E3-S3-01, decision D2).
 * Strict: the visitor says which item, the rating and an optional text. Nothing
 * else (in particular no status, vendor or listing) can be set this way.
 */
export const reviewSchema = z.strictObject({
  bookingItemId: z.string().trim().min(1, "Choose the booking to review"),
  rating: z
    .number("Choose a rating")
    .int("Use a whole number from 1 to 5")
    .min(1, "The rating is from 1 to 5")
    .max(5, "The rating is from 1 to 5"),
  body: z
    .string()
    .trim()
    .max(2000, "Keep the review to 2000 characters")
    .optional()
    .transform((v) => (v ? v : undefined)),
})

export type ReviewInput = z.infer<typeof reviewSchema>
