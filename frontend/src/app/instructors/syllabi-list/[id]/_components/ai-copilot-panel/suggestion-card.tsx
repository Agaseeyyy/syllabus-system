import { Check, Clipboard } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Suggestion } from "./types";

type SuggestionCardProps = {
  suggestion: Suggestion;
  accepted: boolean;
  onAccept: () => void;
  onCopy: () => void;
};

export function SuggestionCard({
  suggestion,
  accepted,
  onAccept,
  onCopy,
}: SuggestionCardProps) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{suggestion.title}</CardTitle>
        {accepted ? (
          <CardAction>
            <Badge variant="secondary">Reviewed</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <CardDescription>{suggestion.body}</CardDescription>
        <div className="flex flex-wrap gap-1.5">
          {suggestion.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2 border-t-0 bg-transparent pt-0">
        <Button type="button" variant="ghost" size="sm" onClick={onCopy}>
          <Clipboard data-icon="inline-start" />
          Copy
        </Button>
        <Button type="button" size="sm" onClick={onAccept}>
          <Check data-icon="inline-start" />
          {accepted ? "Reviewed" : "Review"}
        </Button>
      </CardFooter>
    </Card>
  );
}
