"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { saveProfile } from "@/modules/profile/actions/save-profile.action";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

const ACADEMIC_RANKS = [
  "Lecturer",
  "Instructor I",
  "Instructor II",
  "Instructor III",
  "Assistant Professor I",
  "Assistant Professor II",
  "Assistant Professor III",
  "Assistant Professor IV",
  "Associate Professor I",
  "Associate Professor II",
  "Associate Professor III",
  "Associate Professor IV",
  "Professor I",
  "Professor II",
  "Professor III",
  "Professor IV",
  "Professor V",
  "Professor VI",
];

function credentialList(value: string) {
  return value.split(/[\s,]+/).filter(Boolean);
}

type Props = {
  name: string;
  email: string;
  initialTitle: string | null;
  initialCredentials: string | null;
  isEditing: boolean;
  onSaved: () => void;
  onCancel?: () => void;
};

export function ProfileSetupForm({
  name,
  email,
  initialTitle,
  initialCredentials,
  isEditing,
  onSaved,
  onCancel,
}: Props) {
  const [title, setTitle] = useState(initialTitle ?? "");
  const [credentials, setCredentials] = useState(
    credentialList(initialCredentials ?? "").join(" "),
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const signatory = [
    name.toUpperCase(),
    credentialList(credentials).join(", "),
  ]
    .filter(Boolean)
    .join(", ");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      // Commas are owned by the renderer, so the field accepts a plain list.
      const result = await saveProfile({
        title,
        credentials: credentialList(credentials).join(" "),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      onSaved();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div className="rounded-lg border bg-muted/40 px-3 py-2">
        <p className="text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{email}</p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-title">Position</Label>
        <Input
          id="profile-title"
          list="academic-ranks"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Instructor I"
          autoComplete="off"
          disabled={isPending}
          required
        />
        <datalist id="academic-ranks">
          {ACADEMIC_RANKS.map((rank) => (
            <option key={rank} value={rank} />
          ))}
        </datalist>
        <p className="text-xs text-muted-foreground">
          Your current position or academic rank.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-credentials">Credentials</Label>
        <Input
          id="profile-credentials"
          value={credentials}
          onChange={(event) => setCredentials(event.target.value)}
          placeholder="e.g. MIT PhD DIT"
          autoComplete="off"
          disabled={isPending}
        />
        <p className="text-xs text-muted-foreground">
          Optional. Separate multiple credentials with spaces. The system adds
          commas after your name.
        </p>
        <p className="text-xs text-muted-foreground">
          Signatory:{" "}
          <span className="font-medium text-foreground">{signatory}</span>
        </p>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isPending}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={isPending || !title.trim()}>
          {isPending ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Saving...
            </>
          ) : isEditing ? (
            "Save changes"
          ) : (
            "Save profile"
          )}
        </Button>
      </div>
    </form>
  );
}
