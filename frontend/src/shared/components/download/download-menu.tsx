"use client";

import { DownloadIcon, FileTextIcon, FileType2Icon } from "lucide-react";

import type { DownloadFormat } from "@/shared/types/download";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type DownloadMenuProps = {
  onDownload: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  variant?: "default" | "icon";
  /**
   * Staff export toggle for the manual annotation layer. Public share never
   * renders this menu, so an absent control means "server decides" (clean).
   */
  annotations?: { checked: boolean; onCheckedChange: (checked: boolean) => void };
  /**
   * Workspace only: why the PDF entry is unavailable (preview not ready).
   * Disables the PDF item with this reason on hover; DOCX stays available
   * because it does not depend on the PDF buffer. Absent = PDF armed.
   */
  pdfUnavailableReason?: string;
};

/** The format list shared by both trigger variants. */
function FormatMenuContent({
  onDownload,
  annotations,
  pdfUnavailableReason,
}: {
  onDownload: (format: DownloadFormat) => void;
  annotations?: DownloadMenuProps["annotations"];
  pdfUnavailableReason?: string;
}) {
  const pdfItem = (
    <DropdownMenuItem
      disabled={Boolean(pdfUnavailableReason)}
      onClick={() => onDownload("pdf")}
    >
      <FileTextIcon />
      As PDF
    </DropdownMenuItem>
  );
  return (
    <DropdownMenuContent align="end" className="w-52">
      {annotations ? (
        <>
          <DropdownMenuLabel>Export options</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={annotations.checked}
            // Keep the menu open: the choice applies to the next download.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => annotations.onCheckedChange(checked === true)}
          >
            SDG/GAD/AI highlights
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      <DropdownMenuGroup>
        {pdfUnavailableReason ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span>{pdfItem}</span>
            </TooltipTrigger>
            <TooltipContent sideOffset={8}>{pdfUnavailableReason}</TooltipContent>
          </Tooltip>
        ) : pdfItem}
        <DropdownMenuItem onClick={() => onDownload("docx")}>
          <FileType2Icon />
          As DOCX
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  );
}

export function DownloadMenu({
  onDownload,
  downloadingFormat,
  variant = "default",
  annotations,
  pdfUnavailableReason,
}: DownloadMenuProps) {
  const isDownloading =
    downloadingFormat !== null && downloadingFormat !== undefined;

  if (variant === "icon") {
    return (
      <Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={isDownloading}
                aria-label="Download"
              >
                {isDownloading ? <Spinner /> : <DownloadIcon />}
              </Button>
            </TooltipTrigger>
          </DropdownMenuTrigger>

          <FormatMenuContent onDownload={onDownload} annotations={annotations} pdfUnavailableReason={pdfUnavailableReason} />
        </DropdownMenu>
        <TooltipContent sideOffset={8}>Download</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={isDownloading}>
          {isDownloading ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <DownloadIcon data-icon="inline-start" />
          )}
          Download
        </Button>
      </DropdownMenuTrigger>

      <FormatMenuContent onDownload={onDownload} annotations={annotations} pdfUnavailableReason={pdfUnavailableReason} />
    </DropdownMenu>
  );
}
