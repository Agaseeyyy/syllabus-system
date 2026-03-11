import * as React from "react";
import { Lock, Search, CircleAlert, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { COURSES } from "../data";

// ─── Props ────────────────────────────────────────────────────────────────────

interface CourseStepProps {
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
}

// ─── CourseStep ───────────────────────────────────────────────────────────────

export function CourseStep({ selectedCourseId, onSelectCourse }: CourseStepProps) {
  const [query, setQuery] = React.useState("");

  const filtered = COURSES.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.code.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Card className="border-border shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-3 text-2xl font-bold">
          <div className="size-9 rounded-lg bg-primary/15 text-primary grid place-items-center shrink-0">
            <ClipboardList className="size-5" />
          </div>
          Select Course
        </CardTitle>
        <p className="text-muted-foreground text-sm leading-relaxed mt-1">
          Select the course you are creating a syllabus for. This list is
          populated based on your faculty load for the selected academic year.
        </p>
      </CardHeader>

      <CardContent className="space-y-4 pt-2">
        {/* Search */}
        <div className="relative">
          <Search className="size-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
            placeholder="Search by course code or title..."
          />
        </div>

        {/* Course grid */}
        <div className="grid md:grid-cols-3 gap-3">
          {filtered.map((c) => {
            const active = selectedCourseId === c.id;
            return (
              <button
                key={c.id}
                disabled={c.locked}
                onClick={() => !c.locked && onSelectCourse(c.id)}
                className={cn(
                  "relative rounded-xl border p-4 text-left transition-all",
                  c.locked
                    ? "opacity-50 cursor-not-allowed border-border bg-card/50"
                    : active
                      ? "border-primary bg-primary/8 shadow-sm"
                      : "border-border bg-card hover:border-border/80 hover:bg-accent/30",
                )}
              >
                {c.locked && (
                  <Lock className="absolute top-3 right-3 size-4 text-muted-foreground/60" />
                )}
                <div className="text-xs font-mono text-muted-foreground mb-2">
                  {c.code}
                </div>
                <div className="font-bold text-base text-foreground leading-snug mb-2">
                  {c.title}
                </div>
                <div className="text-xs text-muted-foreground">{c.units}</div>
              </button>
            );
          })}

          {filtered.length === 0 && (
            <div className="col-span-3 rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              No courses match your search.
            </div>
          )}
        </div>

        {/* Tip */}
        <div className="rounded-xl border border-primary/25 bg-primary/8 p-4 flex items-start gap-3">
          <div className="size-8 rounded-full bg-primary/20 text-primary grid place-items-center shrink-0">
            <CircleAlert className="size-4" />
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed pt-1">
            <span className="font-semibold text-foreground">Tip: </span>
            Don't see your course? Check that you selected the correct Academic
            Year in the previous step, or contact the Dean's office.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
