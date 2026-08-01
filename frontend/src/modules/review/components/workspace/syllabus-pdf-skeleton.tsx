import { Skeleton } from "@/shared/components/ui/skeleton";

function Bar({ w = "w-full" }: { w?: string }) {
  return <Skeleton className={`h-1.5 ${w}`} />;
}

function SectionBlock({
  children,
  border = true,
}: {
  children: React.ReactNode;
  border?: boolean;
}) {
  return (
    <div className={`px-2 py-1 ${border ? "border-b border-foreground/20" : ""}`}>
      {children}
    </div>
  );
}

export function SyllabusPdfSkeleton() {
  return (
    <div className="flex flex-1 overflow-auto bg-muted/40 p-4">
      <div className="mx-auto flex w-full max-w-[820px] flex-col gap-4">

        {/* ── PAGE 1 ── */}
        <div className="flex w-full flex-col bg-white shadow-sm">
          <div className="border border-foreground/30">

            {/* Top row: seal + institution text | CSPC-F-COL-13 */}
            <div className="flex items-start justify-between border-b border-foreground/25 px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                <Skeleton className="size-6 shrink-0 rounded-full" />
                <div className="space-y-0.5">
                  <Bar w="w-28" />
                  <Bar w="w-36" />
                  <Bar w="w-20" />
                </div>
              </div>
              <Bar w="w-20" />
            </div>

            {/* Two-column body */}
            <div className="flex">

              {/* ── Left column (~40%) ── */}
              <div className="flex w-[40%] shrink-0 flex-col border-r border-foreground/25">

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-10" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[93%]" /><Bar w="w-[97%]" /><Bar w="w-[85%]" />
                  </div>
                </SectionBlock>

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-12" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[90%]" /><Bar w="w-[96%]" />
                    <Bar w="w-[88%]" /><Bar /><Bar w="w-[94%]" /><Bar w="w-[82%]" />
                  </div>
                </SectionBlock>

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-36" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[91%]" /><Bar w="w-[96%]" /><Bar w="w-[84%]" />
                  </div>
                </SectionBlock>

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-32" />
                  {/* 5 sub-sections */}
                  {[
                    ["w-36","","w-[90%]","w-[96%]"],
                    ["w-40","","w-[88%]"],
                    ["w-36","","w-[92%]","w-[85%]"],
                    ["w-44","","w-[90%]"],
                    ["w-40","","w-[94%]","w-[82%]"],
                  ].map((lines, si) => (
                    <div key={si} className={si > 0 ? "mt-1" : ""}>
                      {lines.map((w, li) =>
                        w === "" ? null : (
                          <div key={li} className={li === 0 ? "mb-0.5" : "mt-0.5"}>
                            <Bar w={w} />
                          </div>
                        )
                      )}
                    </div>
                  ))}
                </SectionBlock>

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-20" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[88%]" /><Bar w="w-[94%]" /><Bar w="w-[79%]" />
                  </div>
                </SectionBlock>

                <SectionBlock>
                  <Skeleton className="mx-auto mb-1 h-2 w-32" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[92%]" /><Bar w="w-[86%]" />
                  </div>
                </SectionBlock>

                <SectionBlock border={false}>
                  <Skeleton className="mb-1 h-2 w-24" />
                  <div className="space-y-0.5">
                    <Bar /><Bar w="w-[88%]" /><Bar w="w-[94%]" />
                    <Bar w="w-[81%]" /><Bar /><Bar w="w-[90%]" />
                  </div>
                </SectionBlock>
              </div>

              {/* ── Right column (~60%) ── */}
              <div className="flex w-[60%] flex-col px-3 py-2">

                {/* College header: shield + COLLEGE OF COMPUTER STUDIES */}
                <div className="mb-2 flex items-center gap-2.5 border-b border-foreground/20 pb-2">
                  <Skeleton className="size-9 shrink-0 rounded-sm" />
                  <div className="flex flex-col items-center gap-0.5 text-center">
                    <Bar w="w-48" />
                    <Bar w="w-12" />
                  </div>
                </div>

                {/* SYLLABUS centered block */}
                <div className="mb-2.5 flex flex-col items-center gap-0.5 border-b border-foreground/20 pb-2.5">
                  <Skeleton className="h-2 w-14" />
                  <Skeleton className="h-3 w-56" />
                  <Bar w="w-32" />
                </div>

                {/* I. COURSE INFORMATION */}
                <div className="mb-1.5">
                  <Skeleton className="h-2.5 w-32" />
                </div>

                {/* Key-value pairs A–I, colons vertically aligned */}
                <div className="mb-2 space-y-1.5">
                  {[
                    "w-52", // A
                    "w-16", // B
                    "w-52", // C
                    "w-10", // D
                    "w-48", // E
                    "w-8",  // F
                    "w-36", // G
                    "w-44", // H
                    "",     // I
                  ].map((valW, i) => (
                    <div key={i} className="flex items-center">
                      <div className="flex w-44 shrink-0 items-center justify-between pr-0.5">
                        <Bar w="w-36" />
                        <span className="shrink-0 text-[9px] text-foreground/40">:</span>
                      </div>
                      {valW && <Skeleton className={`h-1.5 ${valW}`} />}
                    </div>
                  ))}
                </div>

                {/* Course description body */}
                <div className="space-y-1">
                  <Bar /><Bar w="w-[98%]" /><Bar /><Bar w="w-[96%]" />
                  <Bar /><Bar w="w-[95%]" /><Bar w="w-[99%]" /><Bar /><Bar w="w-[88%]" />
                </div>
              </div>
            </div>
          </div>

          {/* Page footer */}
          <div className="flex items-center justify-between px-4 py-1">
            <Skeleton className="h-1.5 w-36" />
            <Skeleton className="h-1.5 w-10" />
            <Skeleton className="h-1.5 w-16" />
          </div>
        </div>

        {/* ── PAGE 2 ── */}
        <div className="flex w-full flex-col bg-white shadow-sm">
          <div className="border border-foreground/30">

            {/* Same top row */}
            <div className="flex items-start justify-between border-b border-foreground/25 px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                <Skeleton className="size-6 shrink-0 rounded-full" />
                <div className="space-y-0.5">
                  <Bar w="w-28" />
                  <Bar w="w-36" />
                  <Bar w="w-20" />
                </div>
              </div>
              <Bar w="w-20" />
            </div>

            {/* Section II title */}
            <div className="px-3 py-1.5">
              <Skeleton className="h-2 w-64" />
            </div>

            {/* INTENDED LEARNING OUTCOMES (ILO) — merged header */}
            <div className="mx-3 flex items-center justify-center border border-b-0 border-foreground/25 bg-muted/10 py-1">
              <Skeleton className="h-2 w-48" />
            </div>

            {/* 5-column table */}
            <div className="mx-3 mb-3 overflow-hidden border border-foreground/25">
              {/* Column headers */}
              <div className="grid grid-cols-[15%_21.25%_21.25%_21.25%_21.25%] border-b border-foreground/25">
                {[
                  ["w-16", ""],
                  ["w-24", "w-14"],
                  ["w-28", "w-18"],
                  ["w-20", "w-10"],
                  ["w-20", "w-14"],
                ].map(([w1, w2], i) => (
                  <div
                    key={i}
                    className={`flex flex-col items-center gap-0.5 px-1.5 py-1.5 text-center ${i < 4 ? "border-r border-foreground/20" : ""}`}
                  >
                    <Skeleton className={`h-2 ${w1}`} />
                    {w2 && <Skeleton className={`h-1.5 ${w2}`} />}
                  </div>
                ))}
              </div>

              {/* Row 1 */}
              <div className="grid grid-cols-[15%_21.25%_21.25%_21.25%_21.25%] border-b border-foreground/20">
                {[
                  ["w-full","w-[82%]","w-[90%]","w-full","w-[76%]"],
                  ["w-[90%]","w-full","w-[85%]","w-[90%]","w-full","w-[82%]"],
                  ["w-[95%]","w-full","w-[88%]","w-[92%]","w-full","w-[85%]"],
                  ["w-[90%]","w-full","w-[85%]","w-[90%]","w-full","w-[88%]"],
                  ["w-[92%]","w-full","w-[90%]","w-[85%]","w-full","w-[88%]"],
                ].map((lines, ci) => (
                  <div key={ci} className={`space-y-0.5 p-1.5 ${ci < 4 ? "border-r border-foreground/15" : ""}`}>
                    {lines.map((w, li) => <Skeleton key={li} className={`h-1.5 ${w}`} />)}
                  </div>
                ))}
              </div>

              {/* Row 2 */}
              <div className="grid grid-cols-[15%_21.25%_21.25%_21.25%_21.25%]">
                {[
                  ["w-full","w-[84%]","w-[91%]","w-full"],
                  ["w-[88%]","w-full","w-[90%]","w-[85%]","w-full"],
                  ["w-[92%]","w-full","w-[85%]","w-[90%]","w-full"],
                  ["w-[85%]","w-full","w-[90%]","w-[82%]"],
                  ["w-[90%]","w-full","w-[88%]","w-[86%]"],
                ].map((lines, ci) => (
                  <div key={ci} className={`space-y-0.5 p-1.5 ${ci < 4 ? "border-r border-foreground/15" : ""}`}>
                    {lines.map((w, li) => <Skeleton key={li} className={`h-1.5 ${w}`} />)}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Page footer */}
          <div className="flex items-center justify-between px-4 py-1">
            <Skeleton className="h-1.5 w-36" />
            <Skeleton className="h-1.5 w-10" />
            <Skeleton className="h-1.5 w-16" />
          </div>
        </div>

      </div>
    </div>
  );
}
