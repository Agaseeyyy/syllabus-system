import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

type PersonAvatarProps = {
  initials: string;
  title?: string;
  className?: string;
  fallbackClassName?: string;
  size?: "default" | "sm" | "lg" | undefined;
};

export function PersonAvatar({
  initials,
  title,
  className,
  fallbackClassName,
  size = "default",
}: PersonAvatarProps) {
  return (
    <Avatar size={size} title={title} className={cn("cursor-help", className)}>
      <AvatarFallback
        className={cn(
          "bg-primary text-xs font-semibold text-foreground",
          fallbackClassName,
        )}
        title={title}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
