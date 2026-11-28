import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  getMyProfile,
  type MyProfile,
} from "@/modules/profile/data/get-my-profile";

/**
 * The signed-in signatory's profile, or null when it cannot be read or the
 * role does not author signatories. Never throws: a transient API failure must
 * not lock every user out of the app.
 */
export async function getProfileGate(): Promise<MyProfile | null> {
  const session = await requireUser();
  if (session.user.role === ROLES.ADMIN || session.user.role === ROLES.STAFF) {
    return null;
  }

  const profile = await getMyProfile();
  if (!profile.ok) {
    console.error("Profile check failed:", profile.error);
    return null;
  }
  return profile.data;
}
