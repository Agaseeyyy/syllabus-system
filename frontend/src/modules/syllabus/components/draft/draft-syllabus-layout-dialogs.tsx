"use client";

import type { Dispatch, SetStateAction } from "react";

import { ConfirmDialog } from "./confirm-dialog";
import type { SubmitConfirm } from "@/modules/syllabus/hooks/use-submit-syllabus";
import type { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";

type ReplaceConfirm = ReturnType<typeof useDraftSyllabusAi>["replaceConfirm"];

export function DraftSyllabusConfirmDialogs({
  replaceConfirm,
  setReplaceConfirm,
  submitConfirm,
  setSubmitConfirm,
}: {
  replaceConfirm: ReplaceConfirm;
  setReplaceConfirm: Dispatch<SetStateAction<ReplaceConfirm>>;
  submitConfirm: SubmitConfirm | null;
  setSubmitConfirm: Dispatch<SetStateAction<SubmitConfirm | null>>;
}) {
  return (
    <>
      <ConfirmDialog
        open={replaceConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setReplaceConfirm(null);
        }}
        title={replaceConfirm?.title ?? ""}
        description={replaceConfirm?.description ?? ""}
        confirmLabel="Replace"
        onConfirm={() => {
          replaceConfirm?.onConfirm();
          setReplaceConfirm(null);
        }}
      />

      <ConfirmDialog
        open={submitConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setSubmitConfirm(null);
        }}
        title={submitConfirm?.title ?? ""}
        description={submitConfirm?.description ?? ""}
        confirmLabel={submitConfirm?.confirmLabel ?? "Submit"}
        cancelLabel="Keep Editing"
        onConfirm={() => {
          submitConfirm?.onConfirm();
          setSubmitConfirm(null);
        }}
      />
    </>
  );
}
