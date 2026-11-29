"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { ProfileSetupForm } from "@/modules/profile/components/profile-setup-form";
import type { MyProfile } from "@/modules/profile/types";
import { ProfileDialogContext } from "@/shared/components/profile/profile-dialog-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";

type Props = {
  children: React.ReactNode;
};

/**
 * Keeps the first-sign-in setup in place instead of navigating away: an
 * incomplete profile opens a blocking dialog over the current page, and the
 * same dialog is reopened from the user menu to edit it later.
 *
 * The profile is fetched after hydration rather than in the layout. Reading the
 * session during the server render made every role route a blocking route under
 * Cache Components, and the dialog only needs this data once the page is live.
 */
export function ProfileDialogProvider({ children }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [completedHere, setCompletedHere] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/v1/users/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: MyProfile } | null) => {
        if (cancelled || !data?.user) return;
        setProfile(data.user);
        if (!data.user.profileCompletedAt) setOpen(true);
      })
      .catch(() => {
        // Fail open: a transient profile read must not lock the app.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const mustComplete = Boolean(profile) && !profile?.profileCompletedAt;
  const locked = mustComplete && !completedHere;

  function handleSaved(user: MyProfile) {
    setProfile(user);
    setCompletedHere(true);
    setOpen(false);
    router.refresh();
  }

  return (
    <ProfileDialogContext.Provider
      value={profile ? { openProfile: () => setOpen(true) } : null}
    >
      {children}
      {profile ? (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            // First sign-in: the profile is required, so the dialog cannot be
            // dismissed until it is saved.
            if (next || !locked) setOpen(next);
          }}
        >
          <DialogContent
            showCloseButton={!locked}
            className="sm:max-w-md"
            onEscapeKeyDown={(event) => {
              if (locked) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (locked) event.preventDefault();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {locked ? "Set up your profile" : "Your profile"}
              </DialogTitle>
              <DialogDescription>
                {locked
                  ? "These details appear in syllabus signatories. You only need to do this once."
                  : "Update the details that appear in syllabus signatories."}
              </DialogDescription>
            </DialogHeader>
            <ProfileSetupForm
              name={profile.name}
              email={profile.email}
              initialTitle={profile.title}
              initialCredentials={profile.credentials}
              isEditing={!locked}
              onSaved={handleSaved}
              onCancel={locked ? undefined : () => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </ProfileDialogContext.Provider>
  );
}
