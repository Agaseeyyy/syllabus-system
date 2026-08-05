"use client";

import { useEffect, useState } from "react";

import { Spinner } from "@/shared/components/ui/spinner";
import { PdfViewer } from "@/shared/components/pdf-viewer";
import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

export function LockedSyllabusDocument({
  syllabi,
}: {
  syllabi: SyllabusDraft;
}) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let url: string | null = null;

    (async () => {
      try {
        const cacheKey = await createPdfCacheKey(
          ["syllabus", syllabi.id, syllabi.template.id],
          syllabi.contents,
        );
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(`/pdf/syllabus/${syllabi.id}/preview`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: syllabi.contents }),
          }),
        );
        url = URL.createObjectURL(blob);
        if (active) setFileUrl(url);
      } catch (error) {
        if (active) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to generate document preview",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      const createdUrl = url;
      if (createdUrl) setTimeout(() => URL.revokeObjectURL(createdUrl), 2000);
    };
  }, [syllabi.id, syllabi.template.id, syllabi.contents]);

  return (
    <div className="h-full min-h-0">
      {loading ? (
        <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner data-icon="inline-start" />
          Loading document...
        </div>
      ) : error ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {error}
        </div>
      ) : fileUrl ? (
        <PdfViewer fileUrl={fileUrl} />
      ) : null}
    </div>
  );
}
