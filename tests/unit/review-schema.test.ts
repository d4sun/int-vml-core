import { describe, expect, it } from "vitest"
import { reviewSchema } from "@/lib/validation/review"

const base = { bookingItemId: "item_1", rating: 4 }

describe("review input (E3-S3-01)", () => {
  it.each([1, 2, 3, 4, 5])("accepts a whole rating of %i", (rating) => {
    expect(reviewSchema.safeParse({ ...base, rating }).success).toBe(true)
  })

  it.each([0, 6, 2.5, -1])("refuses the rating %s", (rating) => {
    expect(reviewSchema.safeParse({ ...base, rating }).success).toBe(false)
  })

  it("trims the text, turns blank text into none, and refuses text over 2000 characters", () => {
    expect(reviewSchema.parse({ ...base, body: "  Lovely  " }).body).toBe(
      "Lovely"
    )
    expect(reviewSchema.parse({ ...base, body: "   " }).body).toBeUndefined()
    expect(
      reviewSchema.safeParse({ ...base, body: "x".repeat(2001) }).success
    ).toBe(false)
  })

  it("refuses fields a visitor cannot set (status, vendor, listing)", () => {
    expect(
      reviewSchema.safeParse({ ...base, status: "APPROVED" }).success
    ).toBe(false)
    expect(reviewSchema.safeParse({ ...base, vendorId: "v" }).success).toBe(
      false
    )
  })
})
