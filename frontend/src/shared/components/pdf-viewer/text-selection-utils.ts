/**
 * Text selection utilities for react-pdf text layers.
 * Adapted from react-pdf-highlighter-plus (MIT license).
 * Handles mapping browser Selection API rects to page-relative coordinates.
 */

export interface SelectedRect {
  top: number;
  left: number;
  width: number;
  height: number;
  pageNumber: number;
}

export interface SelectedTextInfo {
  text: string;
  pageNumber: number;
  rects: SelectedRect[];
  boundingRect: SelectedRect;
}

interface PageElement {
  node: HTMLElement;
  number: number;
}

/**
 * Find the closest `.page` ancestor and extract the page number.
 * react-pdf renders pages with `data-page` attribute.
 */
function getPageFromElement(target: HTMLElement): PageElement | null {
  const node = target.closest("[data-page]");
  if (!node || !(node instanceof HTMLElement)) return null;
  const number = Number((node as HTMLElement).dataset.page);
  return { node, number };
}

/**
 * Get all page elements that a Selection range spans.
 */
function getPagesFromRange(range: Range): PageElement[] {
  const startParent = range.startContainer.parentElement;
  const endParent = range.endContainer.parentElement;
  if (!(startParent instanceof HTMLElement) || !(endParent instanceof HTMLElement)) return [];

  const startPage = getPageFromElement(startParent);
  const endPage = getPageFromElement(endParent);

  if (!startPage?.number || !endPage?.number) return [];
  if (startPage.number === endPage.number) return [startPage];

  const pages: PageElement[] = [];
  const doc = startPage.node.ownerDocument;
  for (let n = startPage.number; n <= endPage.number; n++) {
    const el = doc.querySelector(`[data-page="${n}"]`);
    if (el && el instanceof HTMLElement) {
      const p = getPageFromElement(el);
      if (p) pages.push(p);
    }
  }
  return pages;
}

/**
 * Check if a client rect fits inside a page rect (with some tolerance).
 */
function isClientRectInsidePageRect(
  clientRect: DOMRect,
  pageRect: DOMRect,
): boolean {
  return (
    clientRect.top >= pageRect.top &&
    clientRect.bottom <= pageRect.bottom &&
    clientRect.right <= pageRect.right &&
    clientRect.left >= pageRect.left &&
    clientRect.width > 0 &&
    clientRect.height > 0 &&
    clientRect.width < pageRect.width &&
    clientRect.height < pageRect.height
  );
}

/**
 * Merge overlapping rects on the same line.
 */
function optimizeClientRects(rects: SelectedRect[]): SelectedRect[] {
  const sorted = [...rects].sort((a, b) => {
    const top = a.pageNumber * a.top - b.pageNumber * b.top;
    return top === 0 ? a.left - b.left : top;
  });

  const toRemove = new Set<number>();

  function sameLine(a: SelectedRect, b: SelectedRect) {
    return (
      a.pageNumber === b.pageNumber &&
      Math.abs(a.top - b.top) < 5 &&
      Math.abs(a.height - b.height) < 5
    );
  }

  function overlaps(a: SelectedRect, b: SelectedRect) {
    return a.pageNumber === b.pageNumber && a.left <= b.left && b.left <= a.left + a.width;
  }

  function nextTo(a: SelectedRect, b: SelectedRect) {
    const aRight = a.left + a.width;
    const bRight = b.left + b.width;
    return (
      a.pageNumber === b.pageNumber &&
      a.left <= b.left &&
      aRight <= bRight &&
      b.left - aRight <= 10
    );
  }

  for (let pass = 0; pass <= 2; pass++) {
    for (let i = 0; i < sorted.length; i++) {
      if (toRemove.has(i)) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        if (toRemove.has(j)) continue;
        if (!sameLine(sorted[i], sorted[j])) continue;
        if (overlaps(sorted[i], sorted[j])) {
          sorted[i].width = Math.max(sorted[j].width - sorted[i].left + sorted[j].left, sorted[i].width);
          sorted[i].height = Math.max(sorted[i].height, sorted[j].height);
          toRemove.add(j);
        } else if (nextTo(sorted[i], sorted[j])) {
          sorted[i].width = Math.max(sorted[j].width - sorted[i].left + sorted[j].left, sorted[i].width);
          toRemove.add(j);
        }
      }
    }
  }

  return sorted.filter((_, i) => !toRemove.has(i));
}

/**
 * Map Selection API client rects to page-relative coordinates.
 */
function getClientRects(range: Range, pages: PageElement[]): SelectedRect[] {
  const clientRects = Array.from(range.getClientRects());
  const rects: SelectedRect[] = [];

  for (const clientRect of clientRects) {
    for (const page of pages) {
      const pageRect = page.node.getBoundingClientRect();
      if (isClientRectInsidePageRect(clientRect, pageRect)) {
        rects.push({
          top: clientRect.top + page.node.scrollTop - pageRect.top,
          left: clientRect.left + page.node.scrollLeft - pageRect.left,
          width: clientRect.width,
          height: clientRect.height,
          pageNumber: page.number,
        });
      }
    }
  }

  return optimizeClientRects(rects);
}

/**
 * Compute a single bounding rect from an array of rects.
 */
function getBoundingRect(rects: SelectedRect[]): SelectedRect {
  let firstPageNumber = Number.MAX_SAFE_INTEGER;
  for (const r of rects) {
    firstPageNumber = Math.min(firstPageNumber, r.pageNumber);
  }

  const filtered = rects.filter(
    (r) =>
      (r.left > 0 || r.left + r.width > 0 || r.top > 0 || r.top + r.height > 0) &&
      r.pageNumber === firstPageNumber,
  );

  if (filtered.length === 0) {
    return { top: 0, left: 0, width: 0, height: 0, pageNumber: firstPageNumber };
  }

  const result = filtered.reduce(
    (acc, r) => ({
      top: Math.min(acc.top, r.top),
      left: Math.min(acc.left, r.left),
      width: Math.max(acc.left + acc.width, r.left + r.width) - Math.min(acc.left, r.left),
      height: Math.max(acc.top + acc.height, r.top + r.height) - Math.min(acc.top, r.top),
      pageNumber: firstPageNumber,
    }),
    filtered[0],
  );

  return result;
}

/**
 * Capture the current text selection from the PDF viewer container.
 *
 * Call this on `mouseup` inside the PDF viewer. Uses the browser's native
 * Selection API — no custom mousedown tracking needed.
 *
 * @param container - The PDF viewer container element (must contain `.page` elements)
 * @returns Selected text info, or null if no valid text selection exists.
 */
export function captureSelection(container: HTMLElement): SelectedTextInfo | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;

  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;

  const pages = getPagesFromRange(range);
  if (pages.length === 0) return null;

  const rects = getClientRects(range, pages);
  if (rects.length === 0) return null;

  const text = selection.toString().split("\n").join(" ").trim();
  if (!text) return null;

  return {
    text,
    pageNumber: rects[0].pageNumber,
    rects,
    boundingRect: getBoundingRect(rects),
  };
}
