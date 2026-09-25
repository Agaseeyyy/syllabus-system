import { Separator } from "@/shared/components/ui/separator";

export function StepDivider({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Separator className="flex-1" />
      {active && (
        <span className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Current Step
        </span>
      )}
      <Separator className="flex-1" />
    </div>
  );
}
