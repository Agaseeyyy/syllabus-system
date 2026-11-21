from docx import Document

PATH = ".files/thesis-revision-2026-10/chapter4-4.2.3-ai-architecture.docx"
IMG = ".files/thesis-revision-2026-10/out/ai-request-activity.drawio.png"

content = [
    (0, "Heading 3", "3.2.4 AI-Assisted Content Generation using DeepSeek API"),
    (1, "Normal",
     "The system incorporates an artificial intelligence service that assists instructors in preparing syllabus content. "
     "The service adopted for this purpose is the DeepSeek API, a commercial large language model service that produces "
     "written suggestions from a structured request. Because the content it produces is intended for an official academic "
     "document, its use is governed by explicit rules that keep the instructor in control of what is finally recorded. "
     "This section describes the role of the service, presents an activity model of the complete request-to-apply workflow, "
     "and explains the safeguards that surround it."),
    (2, "Heading 4", "Role of the DeepSeek API"),
    (3, "Normal",
     "In the proposed system the DeepSeek API acts as a content assistant rather than an author. The application server "
     "sends it the instructor's instruction together with the minimum course information needed for the task, and the "
     "service replies with suggested text or with proposed changes to existing text. It does not connect to the syllabus "
     "repository, does not save any result, and cannot change the stored document. Its output is always returned to the "
     "application server, which checks the result and presents it to the instructor as a proposal. The instructor then "
     "decides whether to accept, modify, or reject each suggestion. This division of responsibility preserves academic "
     "authority while still allowing the system to speed up the preparation of course outcomes, teaching-learning plans, "
     "and reference lists."),
    (4, "Heading 4", "Activity Model of the AI-Assisted Workflow"),
    (5, "Normal",
     "Figure 2 presents the workflow as a UML activity diagram. Three swimlanes separate the responsibilities of the "
     "instructor, the application server, and the DeepSeek API. A filled circle marks the start of the activity and a "
     "circled dot marks each possible end. Rounded boxes represent activities, diamonds represent decisions whose "
     "outgoing paths are labelled with the condition that selects them, and a diamond where several paths meet serves as "
     "a merge. The activity begins when the instructor submits a request and ends when the request is refused, when the "
     "proposed changes are rejected, or when the accepted changes have been applied and the instructor has been notified."),
    (6, "Normal", "Figure 2. UML Activity Diagram of the DeepSeek-Assisted Syllabus Workflow"),
    # paragraph 7 is the image anchor and is intentionally left unchanged
    (8, "Normal",
     "As shown in Figure 2, the application server first validates the request and the state of the syllabus. A request "
     "that fails this check is refused and returned to the instructor with an explanation. A valid request is examined "
     "to determine what kind of change is wanted and how wide its scope should be. The workflow then follows one of three "
     "paths: generating a complete syllabus when no section has been selected, generating only the selected section, or "
     "refining specific content when the instructor has identified a particular change. These paths correspond to the "
     "three ways an instructor normally uses the assistant, and all of them rejoin before the content context is prepared."),
    (9, "Normal",
     "The application server then prepares the information to be sent and requests content from the DeepSeek API. Within "
     "the API swimlane, the service interprets the request and produces a draft, refines the draft using the references "
     "supplied with it, and returns the generated content. The application server verifies this content and its "
     "references before anything is stored. Content that fails verification is discarded and reported to the instructor. "
     "Content that passes verification is saved as a proposal and shown as a preview."),
    (10, "Normal",
     "The instructor reviews the proposed changes and may accept, reject, or modify them. Rejected proposals end the "
     "activity without changing the syllabus. Accepted changes are applied by the application server, which rechecks "
     "that the proposal is still valid and that the syllabus has not changed in the meantime. If this check fails, the "
     "instructor is informed and the document is left untouched. If it succeeds, the changes are applied, a receipt is "
     "produced, and the instructor is notified."),
    (11, "Heading 4", "Safeguards and Instructor Authority"),
    (12, "Normal",
     "Several safeguards are built into the workflow. The system confirms that the request concerns the current draft, "
     "that it stays within the course being handled, and that it affects only the content the instructor authorised. "
     "Suggestions are checked against the references available to the system, and any reference that cannot be confirmed "
     "is removed rather than retained. The result is compared with the stored document so that content outside the "
     "requested scope remains unchanged. Finally, no suggestion enters the syllabus until the instructor has reviewed "
     "and accepted it. These measures make the DeepSeek API a supporting tool whose suggestions are always subject to "
     "human judgement, which is consistent with the iterative and review-driven development approach described in "
     "Section 3.2.1."),
]

doc = Document(PATH)
paras = list(doc.paragraphs)

style_by_name = {
    "Heading 3": paras[0].style,
    "Heading 4": paras[2].style,
    "Normal": paras[1].style,
}

for index, style, text in content:
    p = paras[index]
    p.style = style_by_name[style]
    p.text = text

# Remove the old Chapter 4 material after the new section.
for p in paras[13:]:
    p._element.getparent().remove(p._element)

# Remove the Chapter 4 configuration table.
for table in list(doc.tables):
    table._element.getparent().remove(table._element)

# Replace the figure embedded at the original Figure 18 anchor.
with open(IMG, "rb") as fh:
    png = fh.read()
doc.part.related_parts["rId10"]._blob = png

doc.save(PATH)
print("saved", PATH, "paragraphs:", len(doc.paragraphs), "tables:", len(doc.tables))
