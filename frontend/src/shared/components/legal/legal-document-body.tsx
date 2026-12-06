import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { cn } from "@/shared/utils/utils";

import {
  DATA_PROTECTION_OFFICER,
  INSTITUTION,
  type LegalBlock,
  type LegalDocument,
  type LegalRichText,
} from "./legal-document";

const linkClassName =
  "font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function renderRichText(text: LegalRichText) {
  if (typeof text === "string") {
    return text;
  }
  return text.map((segment, index) => {
    if (typeof segment === "string") {
      return segment;
    }
    if (segment.external) {
      return (
        <a
          key={index}
          href={segment.href}
          target="_blank"
          rel="noreferrer"
          aria-label={segment.ariaLabel}
          className={cn(linkClassName, "wrap-anywhere")}
        >
          {segment.text}
        </a>
      );
    }
    return (
      <Link
        key={index}
        href={segment.href}
        aria-label={segment.ariaLabel}
        className={cn(linkClassName, "wrap-anywhere")}
      >
        {segment.text}
      </Link>
    );
  });
}

function LegalBlockRenderer({ block }: { block: LegalBlock }) {
  if (block.type === "list") {
    return (
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-foreground marker:text-muted-foreground">
        {block.items.map((item, index) => (
          <li key={index}>{renderRichText(item)}</li>
        ))}
      </ul>
    );
  }
  return (
    <p className="mt-3 text-sm leading-6 text-foreground">
      {renderRichText(block.text)}
    </p>
  );
}

export function LegalDocumentBody({ document }: { document: LegalDocument }) {
  return (
    <div>
      <div className="space-y-3">
        {document.intro.map((paragraph, index) => (
          <p key={index} className="text-sm leading-6 text-foreground/90">
            {renderRichText(paragraph)}
          </p>
        ))}
      </div>

      <div className="mt-8 space-y-8">
        {document.sections.map((section) => (
          <section key={section.id} aria-labelledby={section.id}>
            <h3
              id={section.id}
              className="text-base font-semibold tracking-tight text-foreground"
            >
              {section.heading}
            </h3>
            {section.blocks.map((block, index) => (
              <LegalBlockRenderer key={index} block={block} />
            ))}
          </section>
        ))}
      </div>

      <div className="my-8">
        <Separator />
      </div>

      <div className="text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">Contact</p>
        <p className="mt-2">
          {INSTITUTION.fullName} ({INSTITUTION.shortName})
        </p>
        <address className="mt-3 space-y-2 not-italic">
          <p className="flex items-start gap-2">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{INSTITUTION.campus}</span>
          </p>
          <p className="flex items-start gap-2">
            <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {DATA_PROTECTION_OFFICER.label}:{" "}
              <Button
                asChild
                variant="link"
                size="bare"
              >
                <a href={`mailto:${DATA_PROTECTION_OFFICER.email}`}>
                  {DATA_PROTECTION_OFFICER.email}
                </a>
              </Button>
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <Button
              asChild
              variant="link"
              size="bare"
            >
              <a href={DATA_PROTECTION_OFFICER.phoneHref}>
                {DATA_PROTECTION_OFFICER.phoneDisplay}
              </a>
            </Button>
          </p>
        </address>
      </div>
    </div>
  );
}
