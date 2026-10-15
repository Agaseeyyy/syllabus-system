"use strict";

const D = require("../src/modules/ai/generation/operation-document");
const { K } = require("./test-ai-expanded-cases.cjs");

const text = value => D.textOf(D.parse(String(value ?? ""))).replace(/\s+/gu, " ").trim();
const same = (left, right) => require("node:util").isDeepStrictEqual(left, right);

const cases = [
  {
    id: "E112",
    category: "docx-import",
    name: "Revise the project requirement while retaining the examination clause",
    fixture: "imported",
    keys: [K.req],
    instruction: "In the Midterm row, replace only the project requirement with exactly Submit an annotated literature map and a one-page research problem brief. Preserve the existing Written Examination clause word for word, and leave the Final row and all other content unchanged.",
    validate(before, after) {
      const oldRows = before[K.req];
      const newRows = after[K.req];
      if (!Array.isArray(oldRows) || oldRows.length !== 2 || !Array.isArray(newRows) || newRows.length !== 2) return false;
      const oldMidterm = text(oldRows[0].project_product_performance_tasks);
      const newMidterm = text(newRows[0].project_product_performance_tasks);
      const oldExam = oldMidterm.split(/(?:Midterm|Written) Examination:/iu)[1]?.trim();
      const newExam = newMidterm.split(/(?:Midterm|Written) Examination:/iu)[1]?.trim();
      const newProject = newMidterm.split(/(?:Midterm|Written) Examination:/iu)[0].replace(/^Midterm Project:\s*/iu, "").trim();
      return newProject === "Submit an annotated literature map and a one-page research problem brief." &&
        Boolean(oldExam) && oldExam === newExam &&
        oldRows[0].grading_period === newRows[0].grading_period && oldRows[0].time_frame === newRows[0].time_frame &&
        same(oldRows[1], newRows[1]);
    },
  },
  {
    id: "E113",
    category: "docx-import",
    name: "Move a Learning Plan row without changing its contents",
    fixture: "imported",
    keys: [K.lp],
    instruction: "Move the second Learning Plan row to the end of the table. Keep every cell value and all other rows unchanged.",
    validate(before, after) {
      const oldRows = before[K.lp];
      const newRows = after[K.lp];
      if (!Array.isArray(oldRows) || oldRows.length < 3 || !Array.isArray(newRows) || newRows.length !== oldRows.length) return false;
      const expected = [...oldRows.slice(0, 1), ...oldRows.slice(2), oldRows[1]];
      const stripSdgMetadata = row => Object.fromEntries(Object.entries(row).filter(([key]) => !["_sdgIds", "_sdgMapping"].includes(key)));
      return expected.every((row, index) => same(stripSdgMetadata(row), stripSdgMetadata(newRows[index])));
    },
  },
  {
    id: "E114",
    category: "existing-edit",
    name: "Append exactly two catalog books to an existing reference list",
    fixture: "existing",
    keys: [K.refs],
    instruction: "Add exactly two new CSPC Library Koha books relevant to introductory computing to the References group. Keep every existing citation and the Tools group unchanged and in order. Use only verified catalog records.",
    validate(before, after) {
      const items = value => D.descendants(D.parse(String(value ?? "")), "li").map(item => text(D.textOf(item)));
      const oldItems = items(before[K.refs]);
      const newItems = items(after[K.refs]);
      if (newItems.length !== oldItems.length + 2) return false;
      let cursor = 0;
      for (const oldItem of oldItems) {
        const index = newItems.indexOf(oldItem, cursor);
        if (index < 0) return false;
        cursor = index + 1;
      }
      const counts = new Map();
      for (const item of oldItems) counts.set(item, (counts.get(item) || 0) + 1);
      const additions = newItems.filter(item => {
        const remaining = counts.get(item) || 0;
        if (remaining === 0) return true;
        counts.set(item, remaining - 1);
        return false;
      });
      return additions.length === 2 && additions.every(item =>
        /library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl/iu.test(item) && /computer|computing|network|data communication|systems?/iu.test(item),
      );
    },
  },
  {
    id: "E115",
    category: "existing-edit",
    name: "Resolve catalog additions under explicit topic exclusions",
    fixture: "existing",
    keys: [K.refs],
    instruction: "Add exactly two new CSPC Library Koha books focused on computer fundamentals or introductory computing systems. Exclude books about networking and data communications. Keep every existing citation and the Tools group unchanged and in order; cite only verified catalog records.",
    validate(before, after) {
      const items = value => D.descendants(D.parse(String(value ?? "")), "li").map(item => text(D.textOf(item)));
      const oldItems = items(before[K.refs]);
      const newItems = items(after[K.refs]);
      if (newItems.length !== oldItems.length + 2) return false;
      let cursor = 0;
      for (const oldItem of oldItems) {
        const index = newItems.indexOf(oldItem, cursor);
        if (index < 0) return false;
        cursor = index + 1;
      }
      const remaining = new Map();
      for (const item of oldItems) remaining.set(item, (remaining.get(item) || 0) + 1);
      const additions = newItems.filter(item => {
        const count = remaining.get(item) || 0;
        if (!count) return true;
        remaining.set(item, count - 1);
        return false;
      });
      return additions.length === 2 && additions.every(item =>
        /library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl/iu.test(item) &&
        /computer|computing/iu.test(item) && !/networking|data communication/iu.test(item),
      );
    },
  },
];

module.exports = { cases };
