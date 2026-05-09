import { RefreshCw, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";

type PromptComposerProps = {
  prompt: string;
  showReset: boolean;
  onPromptChange: (value: string) => void;
  onResetReviews: () => void;
  onSendPrompt: () => void;
};

export function PromptComposer({
  prompt,
  showReset,
  onPromptChange,
  onResetReviews,
  onSendPrompt,
}: PromptComposerProps) {
  return (
    <>
      <Separator />
      <div className="flex flex-col gap-3 p-3">
        {showReset ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-fit"
            onClick={onResetReviews}
          >
            <RefreshCw data-icon="inline-start" />
            Reset reviews
          </Button>
        ) : null}
        <InputGroup>
          <InputGroupTextarea
            value={prompt}
            rows={2}
            placeholder="Ask for a refinement or another suggestion..."
            onChange={(event) => onPromptChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                onSendPrompt();
              }
            }}
          />
          <InputGroupAddon align="block-end" className="justify-end">
            <InputGroupButton
              size="sm"
              variant="default"
              disabled={!prompt.trim()}
              onClick={onSendPrompt}
              aria-label="Send prompt"
            >
              <Send data-icon="inline-start" />
              Send
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
    </>
  );
}
