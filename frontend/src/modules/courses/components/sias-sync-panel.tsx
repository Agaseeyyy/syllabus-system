"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, FileJson, ShieldCheck } from "lucide-react";

import {
  runSiasLiveSyncAction,
  runSiasSyncAction,
  type SiasPlacementGap,
  type SiasSyncReport,
  type SiasUnmatchedInstructor,
  type SiasUnmatchedSubject,
} from "@/modules/courses/actions/run-sias-sync.action";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

type LegacyPayload = {
  list: unknown[][];
  sectionDict: Record<string, string>;
  subjectDict: Record<string, { Code?: string; Name?: string }>;
  instDict: Record<string, { Code?: string; Name?: string }>;
};

type FileSummary = {
  rows: number;
  instructors: number;
  subjects: number;
};

function isLegacyPayload(value: unknown): value is LegacyPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.list) &&
    candidate.sectionDict !== null &&
    typeof candidate.sectionDict === "object" &&
    candidate.subjectDict !== null &&
    typeof candidate.subjectDict === "object" &&
    candidate.instDict !== null &&
    typeof candidate.instDict === "object"
  );
}

async function parseCapture(file: File): Promise<{
  payload: LegacyPayload;
  summary: FileSummary;
}> {
  const text = await file.text();
  let parsed: unknown = JSON.parse(text);
  // A browser evaluate tool may save the response as a JSON string.
  if (typeof parsed === "string") parsed = JSON.parse(parsed);
  if (!isLegacyPayload(parsed)) {
    throw new Error(
      "This file is not a SIAS subject-load payload. Expected { list, sectionDict, subjectDict, instDict }.",
    );
  }
  return {
    payload: parsed,
    summary: {
      rows: parsed.list.length,
      instructors: Object.keys(parsed.instDict).length,
      subjects: Object.keys(parsed.subjectDict).length,
    },
  };
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-background p-4">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  );
}

function SectionLink({ href, children }: { href: string; children: string }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href}>
        {children}
        <ArrowRight />
      </Link>
    </Button>
  );
}

function UnmatchedInstructorTable({
  rows,
}: {
  rows: SiasUnmatchedInstructor[];
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Every instructor code matched an account.
      </p>
    );
  }
  return (
    <div className="max-h-72 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(0, 100).map((row) => (
            <TableRow key={`${row.code ?? "unknown"}-${row.name ?? ""}`}>
              <TableCell>
                <span className="font-mono text-xs">{row.code ?? "—"}</span>
              </TableCell>
              <TableCell>{row.name ?? "—"}</TableCell>
              <TableCell>
                <span className="text-muted-foreground">{row.reason}</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > 100 ? (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          Showing the first 100 of {rows.length}.
        </p>
      ) : null}
    </div>
  );
}

function UnmatchedSubjectTable({ rows }: { rows: SiasUnmatchedSubject[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Every subject code matched a course.
      </p>
    );
  }
  return (
    <div className="max-h-72 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Subject</TableHead>
            <TableHead>Section</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(0, 100).map((row) => (
            <TableRow key={`${row.code ?? "unknown"}-${row.section ?? ""}`}>
              <TableCell>
                <span className="font-mono text-xs">{row.code ?? "—"}</span>
              </TableCell>
              <TableCell>{row.section ?? "—"}</TableCell>
              <TableCell>
                <span className="text-muted-foreground">{row.reason}</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > 100 ? (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          Showing the first 100 of {rows.length}.
        </p>
      ) : null}
    </div>
  );
}

function PlacementGapTable({ rows }: { rows: SiasPlacementGap[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Every matched course resolved to a curriculum placement.
      </p>
    );
  }
  return (
    <div className="max-h-72 overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Course</TableHead>
            <TableHead>Program</TableHead>
            <TableHead>Year</TableHead>
            <TableHead>Section</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={`${row.courseCode ?? ""}-${row.programId ?? ""}-${row.yearLevel ?? ""}`}
            >
              <TableCell>
                <span className="font-mono text-xs">
                  {row.courseCode ?? "—"}
                </span>
              </TableCell>
              <TableCell>{row.programId ?? "—"}</TableCell>
              <TableCell>{row.yearLevel ?? "—"}</TableCell>
              <TableCell>{row.section ?? "—"}</TableCell>
              <TableCell>
                <span className="text-muted-foreground">{row.reason}</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function SiasSyncPanel() {
  const [source, setSource] = useState<"live" | "capture">("live");
  const [period, setPeriod] = useState("26-1");
  const [createCourses, setCreateCourses] = useState(true);
  const [payload, setPayload] = useState<LegacyPayload | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [summary, setSummary] = useState<FileSummary | null>(null);
  const [report, setReport] = useState<SiasSyncReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"preview" | "apply" | null>(null);

  function invalidateReport() {
    setReport(null);
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setReport(null);
    try {
      const parsed = await parseCapture(file);
      setPayload(parsed.payload);
      setFileName(file.name);
      setSummary(parsed.summary);
    } catch (cause) {
      setPayload(null);
      setFileName(null);
      setSummary(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function run(apply: boolean) {
    if (source === "capture" && !payload) return;
    setPending(apply ? "apply" : "preview");
    setError(null);
    const input = {
      period: period.trim(),
      createCourses,
      apply,
    };
    const result =
      source === "live"
        ? await runSiasLiveSyncAction(input)
        : await runSiasSyncAction({ ...input, payload: payload as LegacyPayload });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setReport(result.report);
  }

  const canApply =
    report?.mode === "dry-run" &&
    report.stats.subjectRows > 0 &&
    report.stats.unrecognizedRows === 0 &&
    report.stats.failedInstructors === 0 &&
    pending === null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">SIAS Sync</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Import the SIAS subject load for one period. Only rows for your
          assigned program are planned. Program instructors are matched to the
          SIAS faculty list by name, or by their saved SIAS code when present.
          Courses match by code, and curriculum placements by program,
          semester, and year. Preview first; it writes nothing.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>1. Source</CardTitle>
            <CardDescription>
              {source === "live"
                ? "The server signs in to SIAS with its service account and matches the instructors in your program to the SIAS faculty list. A saved SIAS code wins; otherwise the name must match exactly one faculty."
                : "In SIAS, open Instructors Load, set the period and department, leave Inst blank, refresh, then save the response JSON."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={source === "live" ? "default" : "outline"}
                onClick={() => {
                  setSource("live");
                  invalidateReport();
                  setError(null);
                }}
              >
                Live from SIAS
              </Button>
              <Button
                type="button"
                size="sm"
                variant={source === "capture" ? "default" : "outline"}
                onClick={() => {
                  setSource("capture");
                  invalidateReport();
                  setError(null);
                }}
              >
                Upload a capture
              </Button>
            </div>

            {source === "capture" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="sias-capture">Subject-load JSON</Label>
                <Input
                  id="sias-capture"
                  type="file"
                  accept=".json,application/json"
                  className="cursor-pointer"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void handleFile(file);
                  }}
                />
                {summary && fileName ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2">
                    <FileJson className="size-4 text-muted-foreground" />
                    <span className="max-w-56 truncate text-xs font-medium">
                      {fileName}
                    </span>
                    <Badge variant="outline">{summary.rows} rows</Badge>
                    <Badge variant="outline">
                      {summary.instructors} instructors
                    </Badge>
                    <Badge variant="outline">{summary.subjects} subjects</Badge>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                SIAS has no department-wide subject-load endpoint, so the live
                sync sends one request per program instructor. Codes are read
                from the faculty directory automatically. Only names that match
                no faculty or more than one faculty need a manual SIAS code in
                Users; the preview lists them.
              </p>
            )}

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-2 sm:col-span-1">
                <Label htmlFor="sias-period">Period</Label>
                <Input
                  id="sias-period"
                  value={period}
                  placeholder="26-1"
                  onChange={(event) => {
                    setPeriod(event.target.value);
                    invalidateReport();
                  }}
                />
              </div>
              <div className="flex items-end sm:col-span-2">
                <div className="flex items-center gap-2 pb-2">
                  <Checkbox
                    id="sias-create-courses"
                    checked={createCourses}
                    onCheckedChange={(value) => {
                      setCreateCourses(value === true);
                      invalidateReport();
                    }}
                  />
                  <Label htmlFor="sias-create-courses">
                    Create missing courses from the subject dictionary
                  </Label>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={
                  pending !== null || (source === "capture" && !payload)
                }
                onClick={() => void run(false)}
              >
                {pending === "preview" ? <Spinner /> : null}
                Preview
              </Button>
              <Button
                type="button"
                disabled={!canApply}
                onClick={() => void run(true)}
              >
                {pending === "apply" ? <Spinner /> : null}
                Apply assignments
              </Button>
            </div>

            {report?.mode === "dry-run" ? (
              <p className="mt-4 text-xs text-muted-foreground">
                Apply is enabled only after a clean preview. A clean preview has
                at least one subject row, zero unrecognized rows, and no failed
                instructor fetches.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Review</CardTitle>
            <CardDescription>
              Fix gaps in the existing admin pages, then preview again. Courses
              and placements created there are picked up automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!report ? (
              <div className="flex flex-col gap-3 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldCheck className="size-4" />
                  Nothing has been written
                </span>
                <span>
                  Preview shows matched assignments, unmatched instructor codes,
                  missing courses, and placements that need attention.
                </span>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={report.mode === "apply" ? "success" : "secondary"}>
                    {report.mode === "apply" ? "Applied" : "Preview"}
                  </Badge>
                  <Badge variant="outline">
                    {report.term.periodCode} · {report.term.academicYear} ·{" "}
                    {report.term.semester}
                  </Badge>
                  {report.department ? (
                    <Badge variant="outline">{report.department}</Badge>
                  ) : null}
                  {report.programId ? (
                    <Badge variant="outline">Program {report.programId}</Badge>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Stat label="Instructors" value={report.stats.facultyRows} />
                  <Stat
                    label="Queried instructors"
                    value={report.stats.queriedInstructors}
                  />
                  <Stat
                    label="Subject rows"
                    value={report.stats.subjectRows}
                  />
                  {report.stats.scopedOutRows > 0 ? (
                    <Stat
                      label="Outside program"
                      value={report.stats.scopedOutRows}
                    />
                  ) : null}
                  <Stat
                    label="Assignments"
                    value={report.stats.assignments}
                  />
                  <Stat
                    label="Courses to create"
                    value={report.stats.coursesToCreate}
                  />
                  <Stat
                    label="Unmatched instructors"
                    value={report.stats.unmatchedInstructors}
                  />
                  <Stat
                    label="Unmapped program faculty"
                    value={report.stats.unmappedProgramUsers}
                  />
                  <Stat
                    label="Unmatched subjects"
                    value={report.stats.unmatchedSubjects}
                  />
                  <Stat
                    label="Placement gaps"
                    value={report.stats.placementGaps}
                  />
                  {report.mode === "apply" ? (
                    <Stat label="Created" value={report.stats.created} />
                  ) : null}
                  {report.mode === "apply" ? (
                    <Stat label="Updated" value={report.stats.updated} />
                  ) : null}
                  {report.mode === "apply" ? (
                    <Stat label="Deleted" value={report.stats.deleted} />
                  ) : null}
                </div>

                {report.stats.unrecognizedRows > 0 ? (
                  <Alert variant="destructive">
                    <AlertTitle>Apply is blocked</AlertTitle>
                    <AlertDescription>
                      {report.stats.unrecognizedRows} row(s) did not match the
                      expected shape. The capture is incomplete or uses a new
                      format.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {report.stats.failedInstructors > 0 ? (
                  <Alert variant="destructive">
                    <AlertTitle>Apply is blocked</AlertTitle>
                    <AlertDescription>
                      These instructor codes failed to fetch:{" "}
                      <span className="font-mono text-xs">
                        {report.failedInstructors
                          .map((failure) => failure.code)
                          .join(", ")}
                      </span>
                      . Fix them in Users, then preview again.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {report.unmappedProgramUsers.length > 0 ? (
                  <Alert>
                    <AlertTitle>
                      {report.unmappedProgramUsers.length} program instructor(s)
                      were not matched to SIAS
                    </AlertTitle>
                    <AlertDescription>
                      {report.unmappedProgramUsers
                        .slice(0, 20)
                        .map((user) => user.name)
                        .join(", ")}
                      {report.unmappedProgramUsers.length > 20
                        ? `, and ${report.unmappedProgramUsers.length - 20} more`
                        : ""}
                      . Ask an administrator to set their SIAS code if they teach
                      this term; otherwise ignore them.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {report.mode === "apply" ? (
                  <Alert>
                    <AlertTitle>Sync applied</AlertTitle>
                    <AlertDescription>
                      {report.stats.created} created, {report.stats.updated}{" "}
                      updated, {report.stats.deleted} deleted,{" "}
                      {report.stats.unchanged} unchanged. Courses created:{" "}
                      {report.stats.coursesCreated}.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {report.stats.coursesToCreate > 0 && !createCourses ? (
                  <Alert variant="destructive">
                    <AlertTitle>Missing courses</AlertTitle>
                    <AlertDescription>
                      {report.stats.coursesToCreate} subjects have no matching
                      course. Enable course creation or add them in Courses.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {report.mode === "dry-run" &&
                report.stats.coursesToCreate > 0 &&
                createCourses ? (
                  <p className="text-xs text-muted-foreground">
                    Applying will create {report.stats.coursesToCreate} course(s)
                    before writing assignments.
                  </p>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>SIAS sync failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {report ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card>
            <CardHeader>
              <div className="flex flex-row items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle>Unmatched instructors</CardTitle>
                  <CardDescription>
                    Only names that do not match exactly one SIAS faculty need
                    a saved code.
                  </CardDescription>
                </div>
                <SectionLink href="/program-chair/faculty">Faculty</SectionLink>
              </div>
            </CardHeader>
            <CardContent>
              <UnmatchedInstructorTable
                rows={report.unmatchedInstructors}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-row items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle>Unmatched subjects</CardTitle>
                  <CardDescription>
                    Add the course or set its SIAS code in Courses.
                  </CardDescription>
                </div>
                <SectionLink href="/program-chair/courses">Courses</SectionLink>
              </div>
            </CardHeader>
            <CardContent>
              <UnmatchedSubjectTable rows={report.unmatchedSubjects} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-row items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle>Placement gaps</CardTitle>
                  <CardDescription>
                    Add the program/year/semester placement in Curricula.
                  </CardDescription>
                </div>
                <SectionLink href="/program-chair/curricula">Curricula</SectionLink>
              </div>
            </CardHeader>
            <CardContent>
              <PlacementGapTable rows={report.placementGaps} />
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
