import type { TableMeta as ReactTableMeta } from "@tanstack/react-table";

declare module "@tanstack/react-table" {
  // App-specific metadata passed to column cells via DataTable's tableMeta.
  interface TableMeta<TData> extends ReactTableMeta<TData> {
    viewerRole?: string;
  }
}
