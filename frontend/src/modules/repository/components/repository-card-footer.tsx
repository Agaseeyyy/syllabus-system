import { Eye } from 'lucide-react';
import { CardFooter } from '@/shared/components/ui/card';
import { AvatarGroup } from '@/shared/components/ui/avatar';
import { Button } from '@/shared/components/ui/button';
import { StatusBadge } from '@/shared/components/data-display/status-badge';
import { PersonAvatar } from '@/shared/components/branding/person-avatar';
import { cn } from '@/shared/utils/utils';
import { avatarColorMap } from '@/modules/repository/lib/constants';
import type { RepositoryItem } from '@/modules/repository/types/repository';

type RepositoryCardFooterProps = {
  item: RepositoryItem;
  onView: () => void;
};

export function RepositoryCardFooter({
  item,
  onView,
}: RepositoryCardFooterProps) {
  return (
    <>
      <CardFooter className="flex items-center justify-between gap-2 bg-sidebar border-0 py-0">
        {item.instructors.length > 0 ? (
          <AvatarGroup>
            {item.instructors.map((instructor) => (
              <PersonAvatar
                key={instructor.id}
                size="default"
                initials={instructor.instructorInitials}
                title={instructor.name}
                fallbackClassName={cn(
                  'text-xs font-bold ring-1 ring-foreground/10',
                  avatarColorMap[instructor.instructorColor]
                )}
                src={instructor.image}
                name={instructor.name}
              />
            ))}
          </AvatarGroup>
        ) : (
          <PersonAvatar
            initials="NA"
            title="No instructor assigned"
            size="default"
            fallbackClassName="text-xs font-bold ring-1 ring-foreground/10 bg-muted text-muted-foreground"
          />
        )}
        <StatusBadge status={item.status} />
      </CardFooter>

      <CardFooter className="gap-2">
        <Button
          variant="outline"
          className="flex-1 hover:bg-muted/50 gap-2 text-muted-foreground hover:text-primary"
          onClick={onView}
        >
          <Eye data-icon="inline-start" className="size-4" />
          <span className="text-xs font-semibold">View</span>
        </Button>
      </CardFooter>
    </>
  );
}
