/**
 * Repository list and detail pages are duplicated per role so each role keeps its
 * own sidebar, so links have to stay inside the tree the page was served from.
 */
const WORKSPACE_PREFIXES = ["/admin", "/dean-staff", "/program-chair"] as const;

export function getRepositoryBasePath(pathname: string): string {
  const prefix = WORKSPACE_PREFIXES.find((candidate) =>
    pathname.startsWith(candidate),
  );
  return `${prefix ?? "/instructors"}/repository`;
}
