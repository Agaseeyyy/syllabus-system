import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";

import {
  DATA_PROTECTION_OFFICER,
  INSTITUTION,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_LAST_UPDATED,
  type LegalBlock,
  type LegalDocument,
  type LegalRichText,
} from "../legal-document";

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
          <ArrowUpRight aria-hidden="true" className="ml-0.5 inline-block size-3.5 align-middle" />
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
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-foreground marker:text-muted-foreground">
        {block.items.map((item, index) => (
          <li key={index}>{renderRichText(item)}</li>
        ))}
      </ul>
    );
  }
  return <p className="mt-3 text-base leading-7 text-foreground">{renderRichText(block.text)}</p>;
}

/**
 * Shared shell for the public legal documents. It is a server component with
 * no auth check: signed-out visitors reach these pages directly, and the
 * only exits are the sign-in link and the companion document.
 */
export function LegalPageShell({ document }: { document: LegalDocument }) {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/img/logo.png"
              alt=""
              width={44}
              height={44}
              className="size-11 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                {INSTITUTION.fullName}
              </p>
              <p className="text-base leading-tight font-semibold">
                {INSTITUTION.systemName} ({INSTITUTION.systemShortName})
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="default">
            <Link href="/login">
              <ArrowLeft aria-hidden="true" />
              Back to sign in
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="text-sm font-semibold tracking-widest text-primary uppercase">
          {document.kicker}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {document.title}
        </h1>

        <div className="mt-4 space-y-3">
          {document.intro.map((paragraph, index) => (
            <p key={index} className="text-base leading-7 text-foreground/90 sm:text-lg sm:leading-8">
              {renderRichText(paragraph)}
            </p>
          ))}
        </div>

        <dl
          aria-label="Document details"
          className="mt-6 flex flex-wrap gap-x-8 gap-y-2 border-y border-border py-4 text-sm"
        >
          <div className="flex gap-2">
            <dt className="font-medium text-muted-foreground">Effective date</dt>
            <dd className="font-medium text-foreground">{LEGAL_EFFECTIVE_DATE}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-medium text-muted-foreground">Last updated</dt>
            <dd className="font-medium text-foreground">{LEGAL_LAST_UPDATED}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-medium text-muted-foreground">Companion document</dt>
            <dd>
              <Link
                href={document.companion.href}
                aria-label={document.companion.action}
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {document.companion.label}
                <ArrowRight aria-hidden="true" className="ml-1 inline-block size-3.5 align-middle" />
              </Link>
            </dd>
          </div>
        </dl>

        <div className="mt-10 space-y-10">
          {document.sections.map((section) => (
            <section key={section.id} aria-labelledby={section.id}>
              <h2 id={section.id} className="text-xl font-semibold tracking-tight sm:text-2xl">
                {section.heading}
              </h2>
              {section.blocks.map((block, index) => (
                <LegalBlockRenderer key={index} block={block} />
              ))}
            </section>
          ))}
        </div>

        <div className="mt-12 border-t border-border pt-6">
          <Button asChild variant="outline" size="default">
            <Link href="/login">
              <ArrowLeft aria-hidden="true" />
              Back to sign in
            </Link>
          </Button>
        </div>
      </main>

      <footer className="border-t border-border bg-secondary text-secondary-foreground">
        <div className="mx-auto grid w-full max-w-3xl gap-8 px-4 py-8 sm:grid-cols-2 sm:px-6">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              {INSTITUTION.fullName} ({INSTITUTION.shortName})
            </p>
            <p className="mt-1 text-sm text-secondary-foreground">
              {INSTITUTION.systemName} ({INSTITUTION.systemShortName})
            </p>
            <address className="mt-4 space-y-2 text-sm not-italic">
              <p className="flex items-start gap-2">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>{INSTITUTION.campus}</span>
              </p>
              <p className="flex items-start gap-2">
                <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>
                  {DATA_PROTECTION_OFFICER.label}:{" "}
                  <a
                    href={`mailto:${DATA_PROTECTION_OFFICER.email}`}
                    className="wrap-anywhere font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {DATA_PROTECTION_OFFICER.email}
                  </a>
                </span>
              </p>
              <p className="flex items-start gap-2">
                <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <a
                  href={DATA_PROTECTION_OFFICER.phoneHref}
                  className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {DATA_PROTECTION_OFFICER.phoneDisplay}
                </a>
              </p>
            </address>
          </div>
          <div className="text-sm">
            <nav aria-label="Legal documents">
              <p className="font-semibold text-foreground">Legal documents</p>
              <ul className="mt-3 space-y-2">
                <li>
                  <Link
                    href="/terms"
                    className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy"
                    className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </nav>
            <p className="mt-4">
              <Link
                href="/login"
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Back to sign in
              </Link>
            </p>
            <p className="mt-4 text-secondary-foreground">
              Effective date: {LEGAL_EFFECTIVE_DATE}. Last updated: {LEGAL_LAST_UPDATED}.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
