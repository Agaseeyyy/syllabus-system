"use client";

import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/shared/components/ui/button";
import { repositoryListBase } from "@/shared/utils/role";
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
}: {
  title?: string;
  description?: string;
}) {
  // The link has to return to the repository list of the role tree this page
  // lives in, which is only knowable from the URL.
  const backHref = repositoryListBase(usePathname());
  return (
    <div className="py-16">
    <Empty>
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
    </div>
  );
}
