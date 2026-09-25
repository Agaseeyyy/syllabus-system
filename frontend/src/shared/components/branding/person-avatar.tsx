import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/utils/utils";

type PersonAvatarProps = {
  initials: string;
  title?: string;
  className?: string;
  fallbackClassName?: string;
  size?: "default" | "sm" | "lg" | undefined;
  src?: string | null;
  name?: string;
};

export function PersonAvatar({
  initials,
  title,
  className,
  fallbackClassName,
  src,
  size = "default",
  name,
}: PersonAvatarProps) {
  return (
    <Avatar size={size} title={title} className={cn("cursor-help", className)}>
      <AvatarImage src={src ?? ""} alt={name} loading="lazy" />
      <AvatarFallback className={cn(fallbackClassName)} title={title}>
        <span className="flex size-full items-center justify-center rounded-full bg-primary text-xs font-semibold text-foreground">
          {initials}
        </span>
      </AvatarFallback>
    </Avatar>
  );
}
