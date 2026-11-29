import { describe, expect, it } from "vitest"
import {
  rolesFor,
  vendorCan,
  VENDOR_PERMISSIONS,
} from "@/lib/auth/vendor-permissions"
import { addStaffSchema, removeStaffSchema } from "@/lib/validation/vendor-team"

describe("vendor permission matrix (E7-S1-01)", () => {
  it.each([
    ["manageTeam", ["OWNER"]],
    ["managePayouts", ["OWNER"]],
    ["onboard", ["OWNER"]],
    ["manageListings", ["OWNER", "STAFF"]],
    ["manageAvailability", ["OWNER", "STAFF"]],
    ["viewBookings", ["OWNER", "STAFF"]],
  ] as const)("%s is allowed to %j", (action, roles) => {
    expect(rolesFor(action)).toEqual(roles)
  })

  it("staff may run the day to day but not the team, payouts or onboarding", () => {
    expect(vendorCan("STAFF", "manageTeam")).toBe(false)
    expect(vendorCan("STAFF", "managePayouts")).toBe(false)
    expect(vendorCan("STAFF", "onboard")).toBe(false)
    expect(vendorCan("STAFF", "manageAvailability")).toBe(true)
    expect(vendorCan("OWNER", "manageTeam")).toBe(true)
  })

  it("every action is listed in the matrix", () => {
    expect(Object.keys(VENDOR_PERMISSIONS).sort()).toEqual(
      [
        "manageAvailability",
        "manageListings",
        "manageTeam",
        "managePayouts",
        "onboard",
        "viewBookings",
      ].sort()
    )
  })
})

describe("team input (E7-S1-01)", () => {
  it("normalises the email and refuses a malformed one", () => {
    expect(
      addStaffSchema.parse({ vendorId: "v1", email: "  Staff@Example.COM " })
        .email
    ).toBe("staff@example.com")
    expect(
      addStaffSchema.safeParse({ vendorId: "v1", email: "not-an-email" })
        .success
    ).toBe(false)
  })

  it("refuses unknown fields, so nothing else can be set", () => {
    expect(
      addStaffSchema.safeParse({
        vendorId: "v1",
        email: "a@b.co",
        role: "OWNER",
      }).success
    ).toBe(false)
    expect(
      removeStaffSchema.safeParse({ vendorId: "v1", userId: "u1" }).success
    ).toBe(true)
  })
})
