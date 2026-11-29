import type { VendorRole } from "@prisma/client"

/**
 * What each vendor role may do (E7-S1-01). One table, read by every vendor
 * service, so a rule is changed in one place and tested in one place.
 *
 * - Owners manage the team, payouts and onboarding.
 * - Staff run the day to day: listings, availability and bookings.
 */
export const VENDOR_PERMISSIONS = {
  manageTeam: ["OWNER"],
  managePayouts: ["OWNER"],
  onboard: ["OWNER"],
  manageListings: ["OWNER", "STAFF"],
  manageAvailability: ["OWNER", "STAFF"],
  viewBookings: ["OWNER", "STAFF"],
} as const satisfies Record<string, readonly VendorRole[]>

export type VendorAction = keyof typeof VENDOR_PERMISSIONS

/** The roles allowed to do an action. */
export function rolesFor(action: VendorAction): readonly VendorRole[] {
  return VENDOR_PERMISSIONS[action]
}

/** Whether a role may do an action. */
export function vendorCan(role: VendorRole, action: VendorAction): boolean {
  return (VENDOR_PERMISSIONS[action] as readonly VendorRole[]).includes(role)
}
