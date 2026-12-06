import type { LegalDocument } from "./legal-document";

/**
 * Terms of Service for SAM. Factual statements here are limited to the
 * verified CSPC and SAM facts recorded with the legal pages; legal
 * references name the governing Philippine laws without invented section
 * numbers or penalties.
 */
export const termsDocument: LegalDocument = {
  kicker: "Terms of Service",
  title: "Terms of Service",
  intro: [
    "These Terms of Service govern access to and use of the Syllabus Assistant Manager (SAM), the syllabus system provided by Camarines Sur Polytechnic Colleges (CSPC), Nabua, Camarines Sur 4434, Philippines.",
    "By signing in to SAM or by continuing to use it, you agree to these Terms. If you do not agree, do not use SAM. These Terms apply to authorized CSPC users of SAM. Other CSPC policies on academic work, records, and the acceptable use of technology also apply where relevant.",
  ],
  companion: {
    label: "Privacy Policy",
    href: "/privacy",
    action: "Read the Privacy Policy",
  },
  sections: [
    {
      id: "acceptance-and-scope",
      heading: "1. Acceptance and scope",
      blocks: [
        {
          type: "paragraph",
          text: "SAM is used to prepare, revise, review, approve, store, and retrieve course syllabi and related academic records for CSPC. These Terms cover your access to SAM and the content you create, upload, review, or approve in it.",
        },
        {
          type: "paragraph",
          text: "These Terms are an agreement between you and CSPC for your use of SAM. They do not replace CSPC academic and administrative rules. Where a CSPC policy governs a particular academic activity, that policy continues to apply alongside these Terms.",
        },
      ],
    },
    {
      id: "eligibility-and-accounts",
      heading: "2. Eligibility and account responsibilities",
      blocks: [
        {
          type: "list",
          items: [
            "Use only the CSPC Google Workspace account assigned to you. Sign-in uses CSPC Google Workspace OAuth. SAM receives your account identity and profile data from Google. It does not receive your Google password.",
            "Keep the information in your account accurate and current.",
            "Do not share your account, sign-in session, or access rights with another person. Do not use another person's account.",
            "Your role in SAM, such as instructor, program chair, dean staff, or administrator, determines what you can view and do. Access is limited to the programs, courses, and records assigned to that role.",
            "You are responsible for activity carried out through your account.",
            "Notify CSPC information technology support or the Data Protection Officer promptly if you suspect unauthorized access to your account or device.",
          ],
        },
      ],
    },
    {
      id: "acceptable-use",
      heading: "3. Acceptable use",
      blocks: [
        {
          type: "paragraph",
          text: "Use SAM only for legitimate academic and administrative purposes connected to CSPC syllabi and related records. You must not:",
        },
        {
          type: "list",
          items: [
            "access SAM, another person's account, or records you are not authorized to view;",
            "bypass authentication, role permissions, review steps, or approval workflow controls;",
            "impersonate another person, or misrepresent your identity, role, or authority;",
            "introduce malware, or attempt to disrupt, overload, or gain unauthorized control of SAM or any connected system;",
            "scrape, harvest, or extract data from SAM by automated means except through features CSPC provides for that purpose;",
            "upload or submit unlawful, harassing, or infringing content, or content you do not have the right to use;",
            "falsify a syllabus, review, comment, approval, or any other record in SAM;",
            "use SAM for a purpose unrelated to your authorized CSPC academic or administrative work.",
          ],
        },
      ],
    },
    {
      id: "content-and-ownership",
      heading: "4. Syllabus content and ownership",
      blocks: [
        {
          type: "paragraph",
          text: "Syllabus content and other material you create or upload in SAM remains subject to the ownership rights of CSPC and the author or other rights holder, as applicable. Using SAM does not transfer ownership of your content to CSPC beyond the limited permission in these Terms, and it does not transfer CSPC content to you.",
        },
        {
          type: "paragraph",
          text: "You grant CSPC a limited license to host, store, process, display, back up, and generate PDF and other exports of the content you submit, solely as needed to operate SAM, carry out review and approval workflows, keep academic records, and provide the exports and views SAM offers.",
        },
        {
          type: "list",
          items: [
            "You must have the rights needed for any third-party content you upload, include, or link in a syllabus, including required permissions and attribution.",
            "You are responsible for the accuracy and completeness of content you submit.",
            "Submitted and approved syllabi are kept as CSPC records and remain subject to CSPC policies on records, retention, and archiving.",
          ],
        },
      ],
    },
    {
      id: "ai-assisted-features",
      heading: "5. AI-assisted features",
      blocks: [
        {
          type: "paragraph",
          text: "SAM includes AI-assisted features that can suggest or draft syllabus content. AI outputs are suggestions only. They are not official CSPC records and must be reviewed and corrected by an authorized user before they are submitted, approved, published, or relied upon.",
        },
        {
          type: "list",
          items: [
            "CSPC does not guarantee that AI outputs are accurate, complete, current, or suitable for a particular course or purpose. Check facts, references, learning outcomes, and assessments yourself.",
            "Do not enter sensitive personal information, or other confidential information that is not needed for the task, into an AI feature or prompt. The authorized user remains accountable for the final syllabus and for any decision taken in SAM.",
            "When you use an AI-assisted feature, the content needed to generate the output may be sent to an external model provider configured by CSPC, as described in the Privacy Policy.",
          ],
        },
      ],
    },
    {
      id: "academic-integrity",
      heading: "6. Academic and administrative integrity",
      blocks: [
        {
          type: "paragraph",
          text: "A syllabus that is submitted and approved in SAM is an official record of the course it covers. Approvals must be given only by users with the authority to give them, and the review and approval workflow must not be bypassed, falsified, or carried out in another person's account.",
        },
        {
          type: "paragraph",
          text: "Misuse of SAM, including falsifying academic or administrative records, may lead to disciplinary or administrative action under CSPC rules, in addition to any restriction or suspension of access under Section 9.",
        },
      ],
    },
    {
      id: "privacy",
      heading: "7. Privacy",
      blocks: [
        {
          type: "paragraph",
          text: [
            "SAM processes personal data in the ways described in the ",
            { text: "Privacy Policy", href: "/privacy" },
            ". Please read that policy to understand what data SAM collects, why it is processed, how long it is kept, and the rights you may exercise through the CSPC Data Protection Officer.",
          ],
        },
      ],
    },
    {
      id: "third-party-services",
      heading: "8. Third-party services",
      blocks: [
        {
          type: "paragraph",
          text: "SAM relies on third-party services configured by CSPC, including Google Workspace for sign-in, hosting and database services, and, for AI-assisted features, an external model provider. SAM receives your account identity and profile data from Google Workspace. It does not receive your Google password.",
        },
        {
          type: "paragraph",
          text: "Those services are operated by their respective providers, and their own terms and privacy notices may also apply to the parts they handle. CSPC does not control those providers' systems. Availability of a third-party service, and changes they make, can affect the features SAM can offer.",
        },
      ],
    },
    {
      id: "availability-and-suspension",
      heading: "9. Availability, maintenance, changes, suspension, and termination",
      blocks: [
        {
          type: "list",
          items: [
            "CSPC may maintain, update, or change SAM and its features at any time, and may suspend access temporarily for maintenance, security, or operational reasons. CSPC does not guarantee uninterrupted or error-free service.",
            "CSPC may restrict, suspend, or terminate access, or remove content, where your use breaches these Terms, is unlawful, presents a security risk, or your role or assignment no longer authorizes the access.",
            "Where access ends, these Terms stop applying to new use of SAM. Provisions that by their nature should continue, including ownership, integrity of records, disclaimers, and governing law, remain in effect.",
          ],
        },
      ],
    },
    {
      id: "disclaimers-and-liability",
      heading: "10. Disclaimers and limitation of liability",
      blocks: [
        {
          type: "paragraph",
          text: "To the extent permitted by Philippine law, SAM and its AI-assisted outputs are provided on an as-is and as-available basis, without guaranteed accuracy or fitness for a particular purpose. You remain responsible for reviewing syllabus content and AI suggestions before relying on them.",
        },
        {
          type: "paragraph",
          text: "To the extent permitted by Philippine law, CSPC is not liable for indirect, incidental, or consequential loss arising from use of, or inability to use, SAM or an AI-assisted output. Nothing in these Terms waives or limits liability for gross negligence, willful misconduct, or any right or liability that Philippine law does not allow to be waived or limited.",
        },
      ],
    },
    {
      id: "governing-law",
      heading: "11. Governing law and disputes",
      blocks: [
        {
          type: "paragraph",
          text: "These Terms are governed by Philippine law. Concerns about their application should be raised with CSPC first, in good faith through CSPC channels, so they can be resolved internally where possible.",
        },
        {
          type: "paragraph",
          text: "If a dispute cannot be resolved internally, it is subject to the competent courts of the Philippines, including courts with jurisdiction over Nabua, Camarines Sur.",
        },
      ],
    },
    {
      id: "changes-and-contact",
      heading: "12. Changes to these Terms and contact",
      blocks: [
        {
          type: "paragraph",
          text: "CSPC may update these Terms. The version posted in SAM, with its effective date and last updated date, is the version in effect. Continued use of SAM after an updated version takes effect means you accept the updated Terms.",
        },
        {
          type: "paragraph",
          text: "Questions about these Terms or about your use of SAM may be sent to the CSPC Data Protection Officer at dpo@cspc.edu.ph or 09190770432, or by post to Camarines Sur Polytechnic Colleges, Nabua, Camarines Sur 4434, Philippines.",
        },
      ],
    },
  ],
};
