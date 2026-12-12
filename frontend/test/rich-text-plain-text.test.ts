import { describe, expect, it } from "vitest";
import { cleanHtmlForDisplay, plainTextToHtml } from "@/shared/utils/rich-text";

const BOOK = "Verma, Manoj. 2023. Introduction to computing. Random Publications LLP. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31949.";
const WEB_ONE = "<em>CHED sets guidelines for responsible AI use in higher education</em>. (n.d.). https://pia.gov.ph/news/luzon/ncr/ched-sets-guidelines-for-responsible-ai-use-in-higher-education/";
const WEB_TWO = "<em>Commission on Higher Education</em>. (n.d.). https://ched.gov.ph/gender-and-development";

describe("plainTextToHtml", () => {
  it("keeps blank lines between newline-delimited lines that contain inline marks", () => {
    expect(plainTextToHtml(`${BOOK}\n\n${WEB_ONE}\n\n${WEB_TWO}`)).toBe(
      `<p>${BOOK}</p><p></p><p>${WEB_ONE}</p><p></p><p>${WEB_TWO}</p>`,
    );
  });

  it("leaves canonical block HTML untouched", () => {
    const html = `<p>${BOOK}</p><p></p><p>${WEB_ONE}</p>`;
    expect(plainTextToHtml(html)).toBe(html);
  });

  it("still escapes pure text", () => {
    expect(plainTextToHtml("Larsen & Keller\n\nNext line")).toBe(
      "<p>Larsen &amp; Keller</p><p></p><p>Next line</p>",
    );
  });

  it("does not double-escape entities on an inline-mark line", () => {
    expect(plainTextToHtml("<em>Larsen &amp; Keller</em>\n\nNext line")).toBe(
      "<p><em>Larsen &amp; Keller</em></p><p></p><p>Next line</p>",
    );
  });

  it("escapes tag-like angle brackets in plain text instead of treating them as markup", () => {
    const typed = "Instructor's <notes> typographic \u2019 note: A & B, x < y and y > x at 9:30, counted 3: 12 items.\nSecond line: students' <draft> work stays intact.";
    expect(plainTextToHtml(typed)).toBe(
      "<p>Instructor's &lt;notes&gt; typographic \u2019 note: A &amp; B, x &lt; y and y &gt; x at 9:30, counted 3: 12 items.</p><p>Second line: students' &lt;draft&gt; work stays intact.</p>",
    );
  });

  it("escapes a block-looking tag inside plain text rather than treating the value as block HTML", () => {
    expect(plainTextToHtml("Use <p> tags & <div> blocks")).toBe(
      "<p>Use &lt;p&gt; tags &amp; &lt;div&gt; blocks</p>",
    );
  });

  it("keeps recognised inline marks while escaping stray brackets and bare ampersands on the same line", () => {
    expect(plainTextToHtml("<em>Larsen &amp; Keller</em> & <notes>")).toBe(
      "<p><em>Larsen &amp; Keller</em> &amp; &lt;notes&gt;</p>",
    );
  });
});

describe("cleanHtmlForDisplay", () => {
  it("renders the operation-mode web-reference cell with visible blank lines", () => {
    const html = cleanHtmlForDisplay(`${BOOK}\n\n${WEB_ONE}\n\n${WEB_TWO}`);
    expect(html).toContain("<p></p>");
    expect(html).toBe(`<p>${BOOK}</p><p></p><p>${WEB_ONE}</p><p></p><p>${WEB_TWO}</p>`);
  });

  it("shows tag-like brackets from a plain description as literal text", () => {
    const html = cleanHtmlForDisplay("Instructor's <notes> & x < y at 9:30.\nSecond line.");
    expect(html).toContain("&lt;notes&gt;");
    expect(html).not.toContain("<notes>");
    expect(html).toContain("x &lt; y");
  });

  it("adds a hover title to annotation spans at display time only", () => {
    const stored = '<p><span data-annotation="gad">inclusive design</span> and <span data-annotation="ai">AI tools</span></p>';
    const html = cleanHtmlForDisplay(stored);
    expect(html).toContain('<span data-annotation="gad" title="Gender and Development highlight">inclusive design</span>');
    expect(html).toContain('<span data-annotation="ai" title="Artificial Intelligence highlight">AI tools</span>');
    expect(stored).not.toContain("title=");
  });

  it("keeps an existing span title and humanises custom dimension keys", () => {
    expect(cleanHtmlForDisplay('<p><span data-annotation="sdg" title="Keep me">Energy</span></p>'))
      .toContain('title="Keep me"');
    expect(cleanHtmlForDisplay('<p><span data-annotation="dei_initiative">Equity</span></p>'))
      .toContain('title="Dei initiative highlight"');
  });
});
