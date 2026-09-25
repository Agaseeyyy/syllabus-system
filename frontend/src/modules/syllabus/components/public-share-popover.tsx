"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Globe, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { Switch } from "@/shared/components/ui/switch";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/components/ui/input-group";
import { cn } from "@/shared/utils/utils";

import { setSyllabusPublicShare } from "@/modules/syllabus/actions/set-public-share.action";

type Props = {
  syllabusId: string;
  status?: string;
  isPublic?: boolean;
  shareToken?: string | null;
  className?: string;
};

export function PublicSharePopover({
  syllabusId,
  status,
  isPublic: initialIsPublic = false,
  shareToken: initialToken = null,
  className,
}: Props) {
  const isApproved =
    status === "APPROVED" ||
    status === "Approved" ||
    status === "Checked" ||
    status === "CHECKED";
  const [open, setOpen] = useState(false);
  const [isPublic, setIsPublic] = useState(initialIsPublic);
  const [token, setToken] = useState(initialToken);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setIsPublic(Boolean(initialIsPublic));
  }, [initialIsPublic]);

  useEffect(() => {
    setToken(initialToken);
  }, [initialToken]);

  if (!isApproved) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              variant="outline"
              size="sm"
              disabled
              className={cn("h-8", className)}
              aria-label="Public Share"
            >
              <Share2 className="size-3.5" />
              <span>Share</span>
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent sideOffset={8}>
          Public sharing is available only after syllabus approval.
        </TooltipContent>
      </Tooltip>
    );
  }

  const handleToggle = async (checked: boolean) => {
    setIsLoading(true);
    try {
      const result = await setSyllabusPublicShare(syllabusId, checked);

      if (!result.ok) {
        toast.error(result.error || "Could not update share link. Try again.");
        return;
      }

      setIsPublic(result.isPublic);
      setToken(result.token);
      toast.success(
        result.isPublic ? "Activated public link." : "Disabled public link.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update share link. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const publicUrl =
    typeof window !== "undefined" && token
      ? `${window.location.origin}/public/syllabus/${token}`
      : token
      ? `/public/syllabus/${token}`
      : "";

  const handleCopy = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast.success("Copied public link to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link. Try again.");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className ?? "h-8"}
        >
          <Share2 className="size-3.5" />
          <span>Share</span>
          {isPublic && (
            <span className="size-1.5 rounded-full bg-success animate-pulse" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-84" align="end">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="size-4 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">Public Link</p>
                <p className="text-xs text-muted-foreground">
                  Allow anyone to view this approved syllabus.
                </p>
              </div>
            </div>
            <Switch
              checked={isPublic}
              onCheckedChange={handleToggle}
              disabled={isLoading}
            />
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
            </div>
          ) : isPublic && token ? (
            <div className="space-y-2 pt-1">
              <InputGroup>
                <InputGroupInput
                  value={publicUrl}
                  readOnly
                  className="select-all"
                  aria-label="Public link"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    variant="secondary"
                    onClick={handleCopy}
                    aria-label={copied ? "Link copied" : "Copy public link"}
                  >
                    {copied ? <Check /> : <Copy />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Public viewers see only the official syllabus PDF. The system keeps internal comments, logs, and creator accounts private.
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground pt-1 border-t">
              Enable the switch to create a link that students and external viewers can open without signing in.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
