import { Separator } from "@/shared/components/ui/separator";

export function StepDivider({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Separator className="flex-1 border-t border-dashed border-border/60 bg-transparent" />
      {active && (
        <span className="text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
          Current Step
        </span>
      )}
      <Separator className="flex-1 border-t border-dashed border-border/60 bg-transparent" />
    </div>
  );
}
