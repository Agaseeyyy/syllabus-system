import { SyllabiDataTable } from "./components/SyllabiDataTable";
import type { SyllabusItem } from "./components/SyllabiDataTable";
import rawData from "./data.json";

const data = rawData as unknown as SyllabusItem[];

export default function Page() {
  return (
    <>
      <SyllabiDataTable data={data} />
    </>
  );
}
