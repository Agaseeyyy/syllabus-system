import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

export function RepositoryErrorState({
  title = "Could not load this record",
  description = "The document preview is missing or temporarily unavailable.",
  backHref = "/instructors/repository",
}: {
  title?: string;
  description?: string;
  backHref?: string;
}) {
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestion className="size-4" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <Button variant="outline" asChild>
        <Link href={backHref}>Back to Repository</Link>
      </Button>
    </Empty>
  );
}
