import type { LegalDocument } from "./legal-document";

/**
 * Privacy Policy for SAM. Factual statements here are limited to the
 * verified CSPC and SAM facts recorded with the legal pages; legal
 * references name the governing Philippine laws without invented section
 * numbers or penalties.
 */
export const privacyDocument: LegalDocument = {
  kicker: "Privacy Policy",
  title: "Privacy Policy",
  intro: [
    "This Privacy Policy explains how personal data is processed in the Syllabus Assistant Manager (SAM), the syllabus system of Camarines Sur Polytechnic Colleges (CSPC), Nabua, Camarines Sur 4434, Philippines.",
    "This policy covers SAM only. It is not the privacy policy for the entire CSPC website or for other CSPC systems, which may process personal data for their own purposes.",
  ],
  companion: {
    label: "Terms of Service",
    href: "/terms",
    action: "Read the Terms of Service",
  },
  sections: [
    {
      id: "scope-and-controller",
      heading: "1. Scope and personal information controller",
      blocks: [
        {
          type: "paragraph",
          text: "CSPC is the personal information controller for personal data processed through SAM. CSPC decides why syllabus data, account data, and related records are processed in SAM and under which lawful bases, as explained below.",
        },
        {
          type: "paragraph",
          text: "This policy applies to personal data processed when an authorized user signs in to SAM, prepares or reviews a syllabus, uses an AI-assisted feature, or is recorded in a syllabus, review, or approval workflow.",
        },
      ],
    },
    {
      id: "legal-framework",
      heading: "2. Legal framework",
      blocks: [
        {
          type: "paragraph",
          text: "Processing in SAM is carried out under Philippine law, including the following:",
        },
        {
          type: "list",
          items: [
            "the right to privacy under the 1987 Philippine Constitution;",
            "Republic Act No. 10173, the Data Privacy Act of 2012, its Implementing Rules and Regulations, and issuances of the National Privacy Commission (NPC);",
            "Republic Act No. 10175, the Cybercrime Prevention Act of 2012;",
            "Republic Act No. 8792, the Electronic Commerce Act of 2000;",
            "Republic Act No. 8293, the Intellectual Property Code of the Philippines;",
            "Republic Act No. 9470, the National Archives of the Philippines Act of 2007, where records retention and archiving apply; and",
            "Executive Order No. 2, s. 2016, on Freedom of Information, for requests for official records from a public institution.",
          ],
        },
        {
          type: "paragraph",
          text: "CSPC is a public higher education institution. Its processing in SAM may rely on its public educational mandate, and on consent, contract, legal obligation, and other lawful bases under the Data Privacy Act, depending on the purpose.",
        },
      ],
    },
    {
      id: "data-collected",
      heading: "3. Personal data collected",
      blocks: [
        {
          type: "paragraph",
          text: "SAM processes only the categories of data needed to operate syllabus preparation, review, and approval. Depending on your role and activity, these may include:",
        },
        {
          type: "list",
          items: [
            "account identity data: your name, CSPC email address, Google account identifier, and profile image provided by Google;",
            "role and assignment data: your SAM role and the program, course, or curriculum assignments linked to your account;",
            "syllabus and review content: syllabus text, revisions, comments, approval and review records, and the timestamps of those activities;",
            "files you upload to SAM, and the records generated from them;",
            "technical and session data recorded automatically, such as IP address, browser and device information, sign-in activity, and security logs; and",
            "metadata about your use of AI-assisted features.",
          ],
        },
        {
          type: "paragraph",
          text: "Do not upload unnecessary sensitive personal information into SAM, including into syllabi, files, comments, or AI prompts. Section 6 explains this further.",
        },
      ],
    },
    {
      id: "sources",
      heading: "4. Sources of personal data",
      blocks: [
        {
          type: "list",
          items: [
            "data you provide when you use SAM, including syllabus content, files, and comments;",
            "account identity and profile data received from Google Workspace when you sign in. SAM does not receive your Google password;",
            "role and assignment data from CSPC academic and administrative records; and",
            "data recorded automatically by SAM, such as timestamps and technical and session logs.",
          ],
        },
      ],
    },
    {
      id: "purposes-and-lawful-bases",
      heading: "5. Purposes and lawful bases",
      blocks: [
        {
          type: "paragraph",
          text: "CSPC processes personal data in SAM for the purposes below. The lawful basis stated for each purpose reflects the Data Privacy Act bases that apply to it. CSPC does not rely on consent where another lawful basis applies. References below to the CSPC public mandate mean processing needed for CSPC to carry out its functions as a public higher education institution.",
        },
        {
          type: "list",
          items: [
            "securing authentication and account access, and checking the role and assignments attached to your account: contract and CSPC public mandate, and legitimate interests in securing the system;",
            "delivering and securing SAM and its basic functions: contract and CSPC public mandate, and legitimate interests;",
            "managing syllabi, revisions, reviews, comments, and approvals: contract and CSPC public mandate;",
            "maintaining official academic records: legal obligation and CSPC public mandate, including records rules that apply to CSPC;",
            "AI assistance that you choose to request in SAM: consent, and contract or legitimate interests where the feature is part of the service you requested. An AI feature is optional, and you may choose not to use it;",
            "audit, security monitoring, and incident response: legal obligation and legitimate interests;",
            "communicating with you about your account and SAM: contract, CSPC public mandate, and legitimate interests;",
            "establishing, exercising, or defending legal claims: legal obligation and legitimate interests; and",
            "improving SAM in aggregate form, using data aggregated or anonymized where possible: legitimate interests.",
          ],
        },
        {
          type: "paragraph",
          text: "Where \"contract\" is listed as a basis, CSPC relies on it only where a contractual relationship exists between you and CSPC. Otherwise, the CSPC public mandate, legal obligation, consent, or another applicable basis supports the processing.",
        },
        {
          type: "paragraph",
          text: "The basis may vary by context. Where consent is the basis relied upon for a particular optional processing, you may withdraw it by not using the feature or by contacting the Data Protection Officer, without affecting processing already carried out on that basis.",
        },
      ],
    },
    {
      id: "sensitive-personal-information",
      heading: "6. Sensitive personal information",
      blocks: [
        {
          type: "paragraph",
          text: "SAM is not designed for sensitive personal information. Sensitive personal information is processed only where it is necessary, with a lawful basis or consent as applicable, and within the limits of Philippine law.",
        },
        {
          type: "paragraph",
          text: "Do not place health information, government-issued identification details, financial account details, or other sensitive personal information in syllabi, uploaded files, comments, or AI prompts unless CSPC has asked for it through a proper channel. If you think sensitive information has been entered by mistake, notify the Data Protection Officer promptly.",
        },
      ],
    },
    {
      id: "sharing",
      heading: "7. Sharing and disclosure",
      blocks: [
        {
          type: "paragraph",
          text: "Personal data in SAM is disclosed only as needed for the purposes in Section 5:",
        },
        {
          type: "list",
          items: [
            "to authorized CSPC personnel who need the data for their role, such as the author, reviewers, program chairs, dean staff, and administrators handling a syllabus;",
            "to service providers that process data for CSPC, including Google Workspace, hosting, database and backup services, the configured AI provider, and email services;",
            "to government authorities, courts, the NPC, or through Freedom of Information processes, where disclosure is lawful or required; and",
            "to other authorized SAM users, but only within the syllabus and workflow visibility attached to their role.",
          ],
        },
        {
          type: "paragraph",
          text: "CSPC does not sell or rent personal data processed in SAM, and does not use it for advertising.",
        },
      ],
    },
    {
      id: "ai-and-processors",
      heading: "8. AI features and third-party processors",
      blocks: [
        {
          type: "paragraph",
          text: "When you use an AI-assisted feature, the content needed to generate the output, which may include syllabus text you submit, may be sent to an external model provider configured by CSPC to provide that feature. CSPC applies contractual and security safeguards appropriate to the provider relationship.",
        },
        {
          type: "list",
          items: [
            "Do not include sensitive personal information in prompts or in content sent to an AI feature. Section 6 applies.",
            "AI outputs are suggestions. An authorized user must review them before they become part of a submitted or approved syllabus.",
            "Other service providers, such as Google Workspace and hosting and backup providers, process data only to provide their services to CSPC.",
          ],
        },
      ],
    },
    {
      id: "storage-retention-security",
      heading: "9. Storage, retention, and security",
      blocks: [
        {
          type: "paragraph",
          text: "Personal data in SAM is stored in CSPC systems and databases, and in the systems of authorized service providers that host, back up, or process data for CSPC.",
        },
        {
          type: "list",
          items: [
            "Access to SAM requires sign-in through a CSPC Google Workspace account, and access within SAM is limited by role and assignment.",
            "CSPC applies access controls, authentication, encryption in transit, audit logging, backups, and incident response procedures appropriate to the system.",
            "No online system can guarantee absolute security. Suspected unauthorized access should be reported promptly to the Data Protection Officer (Section 16).",
          ],
        },
        {
          type: "paragraph",
          text: "Data is retained while your account is active and as required by CSPC records retention rules and applicable academic, audit, and legal requirements. Approved syllabi held as official records may be retained longer under those rules. When data is no longer required to be kept, it is securely deleted or anonymized.",
        },
      ],
    },
    {
      id: "cookies-and-sessions",
      heading: "10. Cookies and sessions",
      blocks: [
        {
          type: "paragraph",
          text: "SAM uses essential cookies and session technologies needed for authentication and security, so that your sign-in is recognized and your session remains safe. SAM does not use advertising cookies.",
        },
        {
          type: "paragraph",
          text: "Blocking necessary cookies or session storage may prevent you from signing in or using parts of SAM.",
        },
      ],
    },
    {
      id: "data-subject-rights",
      heading: "11. Your rights as a data subject",
      blocks: [
        {
          type: "paragraph",
          text: "Under the Data Privacy Act, you may exercise the following rights over your personal data in SAM, subject to applicable legal limits:",
        },
        {
          type: "list",
          items: [
            "to be informed about the processing of your personal data;",
            "to object to processing carried out on certain lawful bases;",
            "to access your personal data and the records of its processing;",
            "to rectify inaccurate or incomplete personal data;",
            "to request erasure or blocking of personal data in circumstances allowed by law;",
            "to claim damages where you suffer loss through a violation of your data privacy rights;",
            "to complain to the National Privacy Commission; and",
            "to data portability, where that right applies.",
          ],
        },
        {
          type: "paragraph",
          text: "To exercise any of these rights, contact the Data Protection Officer under Section 16. CSPC may verify your identity before acting on a request, and will respond within the timelines prescribed by the Data Privacy Act, its Implementing Rules and Regulations, and NPC issuances. Requests are free of charge unless a request is unreasonable under the applicable rules.",
        },
      ],
    },
    {
      id: "minors",
      heading: "12. Minors",
      blocks: [
        {
          type: "paragraph",
          text: "SAM is intended primarily for college-level users and authorized CSPC personnel. If a minor is authorized to use SAM, personal data is processed only with the consent of a parent or legal guardian or on another lawful basis permitted by law, and only the data that use requires.",
        },
      ],
    },
    {
      id: "cross-border-transfers",
      heading: "13. Cross-border transfers",
      blocks: [
        {
          type: "paragraph",
          text: "Cloud services and AI model providers configured by CSPC may process personal data outside the Philippines. Where that happens, CSPC uses contractual and organizational safeguards consistent with the Data Privacy Act and NPC rules for cross-border processing.",
        },
      ],
    },
    {
      id: "breach-notification",
      heading: "14. Breach notification",
      blocks: [
        {
          type: "paragraph",
          text: "If a personal data breach occurs in SAM, CSPC will notify the National Privacy Commission and affected data subjects where required, generally within 72 hours of knowledge of the breach, under the Data Privacy Act, its Implementing Rules and Regulations, and NPC rules.",
        },
      ],
    },
    {
      id: "changes",
      heading: "15. Changes to this Privacy Policy",
      blocks: [
        {
          type: "paragraph",
          text: "CSPC may update this Privacy Policy. The version posted in SAM, with its effective date and last updated date, is the version in effect. Continued use of SAM after an updated version takes effect means you acknowledge the updated policy.",
        },
      ],
    },
    {
      id: "contact-and-complaints",
      heading: "16. Contact and complaints",
      blocks: [
        {
          type: "paragraph",
          text: "Questions about this Privacy Policy, or requests under Section 11, may be sent to the CSPC Data Protection Officer at dpo@cspc.edu.ph or 09190770432, or by post to Camarines Sur Polytechnic Colleges, Nabua, Camarines Sur 4434, Philippines.",
        },
        {
          type: "paragraph",
          text: [
            "You may also complain to the National Privacy Commission through its website, ",
            {
              text: "www.privacy.gov.ph",
              ariaLabel: "National Privacy Commission website (www.privacy.gov.ph)",
              href: "https://www.privacy.gov.ph",
              external: true,
            },
            ". Requests for official records held by CSPC may be directed to the CSPC Freedom of Information Office through CSPC Freedom of Information channels, under Executive Order No. 2, s. 2016.",
          ],
        },
      ],
    },
  ],
};
