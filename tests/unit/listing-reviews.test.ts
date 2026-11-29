import { describe, expect, it } from "vitest"
import { averageOf, firstName } from "@/lib/services/listing-reviews"

describe("listing reviews (E3-S3-02)", () => {
  it("the average is to one decimal place, and none when there are no reviews", () => {
    expect(averageOf([])).toBeNull()
    expect(averageOf([5, 4, 4])).toBe(4.3)
    expect(averageOf([5, 4])).toBe(4.5)
    expect(averageOf([3])).toBe(3)
  })

  it("shows only the first name, and a neutral name when there is none", () => {
    expect(firstName("Olive Smith")).toBe("Olive")
    expect(firstName("  Ana  ")).toBe("Ana")
    expect(firstName("")).toBe("A visitor")
    expect(firstName(null)).toBe("A visitor")
  })
})
