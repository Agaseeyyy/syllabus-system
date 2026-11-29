"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { saveProfile } from "@/modules/profile/actions/save-profile.action";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

// DBM-CHED JC No. 3, s. 2022 faculty ranks.
const CHED_RANKS: { label: string; ranks: string[] }[] = [
  {
    label: "Instructor",
    ranks: ["Instructor I", "Instructor II", "Instructor III"],
  },
  {
    label: "Assistant Professor",
    ranks: [
      "Assistant Professor I",
      "Assistant Professor II",
      "Assistant Professor III",
      "Assistant Professor IV",
    ],
  },
  {
    label: "Associate Professor",
    ranks: [
      "Associate Professor I",
      "Associate Professor II",
      "Associate Professor III",
      "Associate Professor IV",
      "Associate Professor V",
    ],
  },
  {
    label: "Professor",
    ranks: [
      "Professor I",
      "Professor II",
      "Professor III",
      "Professor IV",
      "Professor V",
      "Professor VI",
    ],
  },
  {
    label: "College / University",
    ranks: ["College Professor", "University Professor"],
  },
];

const CHED_RANK_VALUES = CHED_RANKS.flatMap((group) => group.ranks);
const OTHER_RANK = "Other";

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
  const storedTitle = initialTitle?.trim() ?? "";
  // A title saved before the list existed (or any custom rank) reopens as
  // Other with its text preserved.
  const [rank, setRank] = useState(
    CHED_RANK_VALUES.includes(storedTitle)
      ? storedTitle
      : storedTitle
        ? OTHER_RANK
        : "",
  );
  const [customTitle, setCustomTitle] = useState(
    CHED_RANK_VALUES.includes(storedTitle) ? "" : storedTitle,
  );
  const title = rank === OTHER_RANK ? customTitle : rank;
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
        <Select
          value={rank}
          onValueChange={setRank}
          disabled={isPending}
        >
          <SelectTrigger id="profile-title" className="w-full">
            <SelectValue placeholder="Select your position" />
          </SelectTrigger>
          <SelectContent
            position="popper"
            className="w-(--radix-select-trigger-width)"
          >
            {CHED_RANKS.map((group) => (
              <SelectGroup key={group.label}>
                <SelectLabel>{group.label}</SelectLabel>
                {group.ranks.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
            <SelectSeparator />
            <SelectItem value={OTHER_RANK}>Other (please specify)</SelectItem>
          </SelectContent>
        </Select>
        {rank === OTHER_RANK ? (
          <Input
            value={customTitle}
            onChange={(event) => setCustomTitle(event.target.value)}
            placeholder="Enter your position"
            autoComplete="off"
            disabled={isPending}
            required
          />
        ) : null}
        <p className="text-xs text-muted-foreground">
          Based on the official DBM-CHED faculty ranks. Choose Other if yours
          is not listed.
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
          Signatory:
          <span className="mt-1 block font-medium text-foreground">
            {signatory}
          </span>
          {title.trim() ? (
            <span className="block font-medium text-foreground">
              {title.trim()}
            </span>
          ) : null}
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
