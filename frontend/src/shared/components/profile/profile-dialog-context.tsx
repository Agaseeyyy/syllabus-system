"use client";

import { createContext, useContext } from "react";

type ProfileDialogContextValue = { openProfile: () => void };

export const ProfileDialogContext =
  createContext<ProfileDialogContextValue | null>(null);

/** Opens the profile dialog from anywhere inside a role layout. */
export function useProfileDialog() {
  return useContext(ProfileDialogContext);
}
