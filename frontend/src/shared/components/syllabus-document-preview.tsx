import { Separator } from "@/shared/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@/shared/components/ui/table";

const LEARNING_OUTCOMES = [
  "Identify major ethical frameworks and their application to AI.",
  "Analyze potential biases in machine learning datasets.",
  "Evaluate the societal impact of automated decision-making.",
  "Develop strategies for accountable AI implementation.",
];

const APPROVALS = [
  { role: "Prepared by", name: "PROF. J. SANTOS" },
  { role: "Reviewed by", name: "DR. SARAH LOPEZ" },
  { role: "Approved by", name: "DEAN A. REYES" },
];

export function SyllabusDocumentPreview() {
  return (
    <main className="flex-1 overflow-y-auto bg-muted/40 p-8">
      <div className="mx-auto max-w-3xl shadow-2xl" style={{ minHeight: "297mm" }}>
        <div
          className="bg-white text-black"
          style={{ fontFamily: "Arial, sans-serif", fontSize: "11pt" }}
        >
          <div className="px-14 py-10">
            <div className="mb-6 flex items-start justify-between border-b-2 border-black pb-4">
              <div className="flex items-start gap-4">
                <div
                  className="flex shrink-0 items-center justify-center rounded-full border-2 border-black"
                  style={{ width: 64, height: 64 }}
                  aria-label="CSPC Logo"
                >
                  <span
                    className="text-center font-black leading-none"
                    style={{ fontSize: "9pt" }}
                  >
                    CSPC
                  </span>
                </div>
                <div className="leading-snug">
                  <p className="font-bold" style={{ fontSize: "10pt" }}>
                    CAMARINES SUR POLYTECHNIC
                  </p>
                  <p className="font-bold" style={{ fontSize: "10pt" }}>
                    COLLEGES
                  </p>
                  <p className="font-bold" style={{ fontSize: "9pt" }}>
                    COLLEGE OF COMPUTER STUDIES
                  </p>
                  <p style={{ fontSize: "8.5pt" }}>Nabua, Camarines Sur</p>
                </div>
              </div>
              <div
                className="border border-black px-3 py-2"
                style={{ fontSize: "8pt", minWidth: 200 }}
              >
                <p className="mb-1 text-center font-bold">OBE SYLLABUS</p>
                <p>Doc. Control No: CSPC-CCS-SYL-2023-01</p>
                <p>Effective Date: August 2023</p>
              </div>
            </div>

            <div className="mb-6 text-center">
              <h1
                className="font-bold uppercase"
                style={{ fontSize: "14pt", letterSpacing: "0.08em" }}
              >
                COURSE SYLLABUS
              </h1>
              <h2 className="mt-1 font-bold" style={{ fontSize: "13pt" }}>
                CS 302: AI Ethics &amp; Society
              </h2>
              <p
                className="mt-0.5 italic text-gray-700"
                style={{ fontSize: "10pt" }}
              >
                1st Semester, AY 2023-2024
              </p>
            </div>

            <Separator className="mb-5 bg-black" />

            <section className="mb-5">
              <h3
                className="mb-2 font-bold uppercase underline"
                style={{ fontSize: "10pt" }}
              >
                I. Vision and Mission
              </h3>
              <p className="mb-1" style={{ fontSize: "10.5pt" }}>
                <strong>Vision:</strong> CSPC as a premier polytechnic college
                in the Bicol Region.
              </p>
              <p style={{ fontSize: "10.5pt", lineHeight: 1.6 }}>
                <strong>Mission:</strong> To provide quality tertiary education
                in the arts, sciences, and technology through instruction,
                research, and extension.
              </p>
            </section>

            <Separator className="mb-5 bg-black" />

            <section className="mb-5">
              <h3
                className="mb-3 font-bold uppercase underline"
                style={{ fontSize: "10pt" }}
              >
                II. Course Information
              </h3>
              <Table>
                <TableBody>
                  <TableRow className="border-0 hover:bg-transparent">
                    <TableCell
                      className="w-1/4 py-0.5 font-bold"
                      style={{ fontSize: "10.5pt" }}
                    >
                      Course Code:
                    </TableCell>
                    <TableCell className="w-1/4 py-0.5" style={{ fontSize: "10.5pt" }}>
                      CS 302
                    </TableCell>
                    <TableCell
                      className="w-1/4 py-0.5 font-bold"
                      style={{ fontSize: "10.5pt" }}
                    >
                      Course Title:
                    </TableCell>
                    <TableCell className="py-0.5" style={{ fontSize: "10.5pt" }}>
                      AI Ethics &amp; Society
                    </TableCell>
                  </TableRow>
                  <TableRow className="border-0 hover:bg-transparent">
                    <TableCell className="py-0.5 font-bold" style={{ fontSize: "10.5pt" }}>
                      Credit Units:
                    </TableCell>
                    <TableCell className="py-0.5" style={{ fontSize: "10.5pt" }}>
                      3 Units (Lec/Lab)
                    </TableCell>
                    <TableCell className="py-0.5 font-bold" style={{ fontSize: "10.5pt" }}>
                      Prerequisite:
                    </TableCell>
                    <TableCell className="py-0.5" style={{ fontSize: "10.5pt" }}>
                      CS 201, PH 101
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </section>

            <Separator className="mb-5 bg-black" />

            <section className="mb-5">
              <h3
                className="mb-2 font-bold uppercase underline"
                style={{ fontSize: "10pt" }}
              >
                III. Course Description
              </h3>
              <p style={{ fontSize: "10.5pt", lineHeight: 1.7 }}>
                This course explores the ethical, social, and policy
                implications of artificial intelligence technologies. Topics
                include algorithmic bias, privacy, accountability, and the
                future of work. Students will engage with case studies to
                understand the real-world impact of AI systems, focusing on the
                responsible development of technology in a globalized society.
              </p>
            </section>

            <Separator className="mb-5 bg-black" />

            <section className="mb-5">
              <h3
                className="mb-2 font-bold uppercase underline"
                style={{ fontSize: "10pt" }}
              >
                IV. Learning Outcomes
              </h3>
              <ul
                className="flex list-disc flex-col gap-1.5 pl-5"
                style={{ fontSize: "10.5pt" }}
              >
                {LEARNING_OUTCOMES.map((outcome) => (
                  <li key={outcome}>{outcome}</li>
                ))}
              </ul>
            </section>

            <Separator className="mb-5 bg-black" />

            <section className="mb-5">
              <h3
                className="mb-4 font-bold uppercase underline"
                style={{ fontSize: "10pt" }}
              >
                V. Approval Sheet
              </h3>
              <div className="mt-6 grid grid-cols-3 gap-8">
                {APPROVALS.map(({ role, name }) => (
                  <div key={role} className="text-center">
                    <div className="mb-1 h-10 border-b border-black" />
                    <p className="font-bold" style={{ fontSize: "9pt" }}>
                      {name}
                    </p>
                    <p className="text-gray-600" style={{ fontSize: "8.5pt" }}>
                      {role}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
