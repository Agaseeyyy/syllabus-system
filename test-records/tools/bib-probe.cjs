// READ-ONLY probe: extract semantic structure of candidate old DOCX templates
// using the application's own extractor. No DB writes, no LLM calls.
const path = require('path');
const ROOT = '/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend';
const { extractSemanticStructure } = require(path.join(ROOT, 'src/modules/templates/docx/semantic-extractor'));

const DOCS = [
  '/home/agaseeyyy/Downloads/IT-316-NETWORKING_2-IAN-BENITEZ.docx',
  '/home/agaseeyyy/Downloads/Web-System-3-old.docx',
];

(async () => {
  for (const doc of DOCS) {
    console.log('\n========== ' + path.basename(doc) + ' ==========');
    try {
      const s = await extractSemanticStructure(doc, { includeFullText: true });
      const sections = s?.sections ?? [];
      console.log('sections total:', sections.length);
      console.log('--- paragraphs matching REFERENCE / BIBLIO / ADDITIONAL / WEEK ---');
      for (const sec of sections) {
        if (sec.type !== 'paragraph') continue;
        const text = String(sec.fullText ?? sec.text ?? '').trim();
        if (!text) continue;
        if (/reference|biblio|additional|supplement|week|reading/i.test(text)) {
          console.log(`[${sec.blockId}] bodyIndex=${sec.bodyIndex} len=${text.length} :: ${text.slice(0, 300).replace(/\s+/g, ' ')}`);
        }
      }
      console.log('--- table summaries ---');
      for (const sec of sections) {
        if (sec.type !== 'table') continue;
        const rows = sec.fullRows ?? [];
        const first = (rows[0] ?? []).map(c => String(c ?? '').replace(/\s+/g, ' ').slice(0, 45));
        const second = (rows[1] ?? []).map(c => String(c ?? '').replace(/\s+/g, ' ').slice(0, 45));
        console.log(`[${sec.blockId}] rows=${sec.rows} cols=${sec.cols} :: r0=${JSON.stringify(first)} :: r1=${JSON.stringify(second)}`);
      }
      console.log('--- first 25 paragraph headings (body order) ---');
      for (const sec of sections.slice(0, 60)) {
        if (sec.type !== 'paragraph') continue;
        const text = String(sec.fullText ?? sec.text ?? '').trim();
        if (text) console.log(`[${sec.blockId}] ${text.slice(0, 120).replace(/\s+/g, ' ')}`);
      }
    } catch (e) {
      console.log('EXTRACT ERROR:', e?.message ?? e);
    }
  }
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
