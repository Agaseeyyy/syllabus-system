// READ-ONLY follow-up: full reference region + weekly-table check for IT-316
const path = require('path');
const ROOT = '/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend';
const { extractSemanticStructure } = require(path.join(ROOT, 'src/modules/templates/docx/semantic-extractor'));
(async () => {
  const doc = '/home/agaseeyyy/Downloads/IT-316-NETWORKING_2-IAN-BENITEZ.docx';
  const s = await extractSemanticStructure(doc, { includeFullText: true });
  const sections = s.sections ?? [];
  console.log('--- full text p_236 .. p_270 (course resources / references) ---');
  for (const sec of sections) {
    const id = sec.blockId ?? '';
    if (/^p_(23[6-9]|2[4-6][0-9]|270)$/.test(id)) {
      console.log(`[${id}] type=${sec.type} :: ${String(sec.fullText ?? sec.text ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
    }
  }
  console.log('\n--- tbl_2 full rows (teaching-learning matrix) ---');
  const t2 = sections.find(x => x.blockId === 'tbl_2');
  if (t2) for (const [i, row] of (t2.fullRows ?? []).entries()) {
    console.log(i + ': ' + JSON.stringify(row.map(c => String(c ?? '').replace(/\s+/g, ' ').slice(0, 80))));
  }
})().catch(e => { console.error('FATAL', e?.message ?? e); process.exitCode = 1; });
