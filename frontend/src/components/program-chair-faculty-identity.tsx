import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

type ProgramChairFacultyIdentityProps = {
  initials: string;
  name: string;
  secondaryText: string;
  avatarClassName?: string;
  nameClassName?: string;
  secondaryTextClassName?: string;
};

export function ProgramChairFacultyIdentity({
  initials,
  name,
  secondaryText,
  avatarClassName,
  nameClassName,
  secondaryTextClassName,
}: ProgramChairFacultyIdentityProps) {
  return (
    <div className="flex items-center gap-3">
      <Avatar className={cn("shrink-0", avatarClassName)}>
        <AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
          {initials}
        </AvatarFallback>
      </Avatar>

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
