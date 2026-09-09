import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { cn } from "@/shared/utils/utils";

type ProgramChairFacultyIdentityProps = {
  initials: string;
  name: string;
  secondaryText: string;
  /** Optional avatar URL (e.g. Google account image). Falls back to initials. */
  image?: string | null;
  avatarClassName?: string;
  nameClassName?: string;
  secondaryTextClassName?: string;
};

export function ProgramChairFacultyIdentity({
  initials,
  name,
  secondaryText,
  image,
  avatarClassName,
  nameClassName,
  secondaryTextClassName,
}: ProgramChairFacultyIdentityProps) {
  return (
    <div className="flex items-center gap-3">
      <PersonAvatar
        initials={initials}
        title={name}
        src={image ?? null}
        name={name}
        className={cn("shrink-0", avatarClassName)}
      />

      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium text-foreground", nameClassName)}>
          {name}
        </p>
        <p className={cn("text-xs text-muted-foreground", secondaryTextClassName)}>
          {secondaryText}
        </p>
      </div>
    </div>
  );
}
