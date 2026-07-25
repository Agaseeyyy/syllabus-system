import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import type { ProgramOutcome } from "@/modules/templates/types/template";

export function ProgramOutcomesReference({
  selectedOutcomes,
}: {
  selectedOutcomes: ProgramOutcome[];
}) {
  return (
    <div className="flex flex-col gap-3 p-1">
      {selectedOutcomes.map((outcome) => (
        <Card key={outcome.id} size="sm">
          <CardHeader>
            <CardTitle>
              {outcome.id}: {outcome.description}
            </CardTitle>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
