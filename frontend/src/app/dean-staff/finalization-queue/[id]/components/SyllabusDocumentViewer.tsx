export function SyllabusDocumentViewer() {
  return (
    <main className="flex-1 overflow-y-auto bg-muted/40 p-8">
      <div className="mx-auto max-w-3xl shadow-2xl" style={{ minHeight: "297mm" }}>
        <div
          className="bg-white text-black"
          style={{ fontFamily: "Arial, sans-serif", fontSize: "11pt" }}
        >
          <div className="px-14 py-10">
            {/* ── Document header ── */}
            <div className="flex items-start justify-between pb-4 mb-6 border-b-2 border-black">
              <div className="flex items-start gap-4">
                <div
                  className="shrink-0 flex items-center justify-center rounded-full border-2 border-black"
                  style={{ width: 64, height: 64 }}
                  aria-label="CSPC Logo"
                >
                  <span
                    className="font-black text-center leading-none"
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
                <p className="font-bold text-center mb-1">OBE SYLLABUS</p>
                <p>Doc. Control No: CSPC-CCS-SYL-2023-01</p>
                <p>Effective Date: August 2023</p>
              </div>
            </div>

            {/* ── Title block ── */}
            <div className="text-center mb-6">
              <h1
                className="font-bold uppercase"
                style={{ fontSize: "14pt", letterSpacing: "0.08em" }}
              >
                COURSE SYLLABUS
              </h1>
              <h2 className="font-bold mt-1" style={{ fontSize: "13pt" }}>
                CS 302: AI Ethics &amp; Society
              </h2>
              <p
                className="italic mt-0.5 text-gray-700"
                style={{ fontSize: "10pt" }}
              >
                1st Semester, AY 2023-2024
              </p>
            </div>

            <hr className="border-t-2 border-black mb-5" />

            {/* ── I. Vision and Mission ── */}
            <section className="mb-5">
              <h3
                className="font-bold underline uppercase mb-2"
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

            <hr className="border-t border-black mb-5" />

            {/* ── II. Course Information ── */}
            <section className="mb-5">
              <h3
                className="font-bold underline uppercase mb-3"
                style={{ fontSize: "10pt" }}
              >
                II. Course Information
              </h3>
              <table className="w-full" style={{ fontSize: "10.5pt" }}>
                <tbody>
                  <tr>
                    <td className="font-bold py-0.5 w-1/4">Course Code:</td>
                    <td className="py-0.5 w-1/4">CS 302</td>
                    <td className="font-bold py-0.5 w-1/4">Course Title:</td>
                    <td className="py-0.5">AI Ethics &amp; Society</td>
                  </tr>
                  <tr>
                    <td className="font-bold py-0.5">Credit Units:</td>
                    <td className="py-0.5">3 Units (Lec/Lab)</td>
                    <td className="font-bold py-0.5">Prerequisite:</td>
                    <td className="py-0.5">CS 201, PH 101</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <hr className="border-t border-black mb-5" />

            {/* ── III. Course Description ── */}
            <section className="mb-5">
              <h3
                className="font-bold underline uppercase mb-2"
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

            <hr className="border-t border-black mb-5" />

            {/* ── IV. Learning Outcomes ── */}
            <section className="mb-5">
              <h3
                className="font-bold underline uppercase mb-2"
                style={{ fontSize: "10pt" }}
              >
                IV. Learning Outcomes
              </h3>
              <ul
                className="space-y-1.5 pl-5"
                style={{ fontSize: "10.5pt", listStyleType: "disc" }}
              >
                <li>
                  Identify major ethical frameworks and their application to AI.
                </li>
                <li>
                  Analyze potential biases in machine learning datasets.
                </li>
                <li>
                  Evaluate the societal impact of automated decision-making.
                </li>
                <li>
                  Develop strategies for accountable AI implementation.
                </li>
              </ul>
            </section>

            <hr className="border-t border-black mb-5" />

            {/* ── V. Approval Sheet ── */}
            <section className="mb-5">
              <h3
                className="font-bold underline uppercase mb-4"
                style={{ fontSize: "10pt" }}
              >
                V. Approval Sheet
              </h3>
              <div className="grid grid-cols-3 gap-8 mt-6">
                {[
                  { role: "Prepared by", name: "PROF. J. SANTOS" },
                  { role: "Reviewed by", name: "DR. SARAH LOPEZ" },
                  { role: "Approved by", name: "DEAN A. REYES" },
                ].map(({ role, name }) => (
                  <div key={role} className="text-center">
                    <div className="border-b border-black mb-1 h-10" />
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
