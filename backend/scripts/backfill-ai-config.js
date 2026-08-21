const { prisma } = require('../src/shared/lib/db');

async function backfillAiConfig() {
  const templates = await prisma.template.findMany({ select: { id: true, name: true, structure: true } });
  for (const t of templates) {
    if (!t.structure || typeof t.structure !== 'object') continue;
    let changed = false;
    const structure = { ...t.structure };
    if (Array.isArray(structure.variables)) {
      structure.variables = structure.variables.map((v) => {
        if (v.aiConfig && typeof v.aiConfig.enabled === 'boolean') return v;
        const enabled = !v.locked;
        // Course-info heuristic: disable AI for obvious metadata even if unlocked (defensive)
        const key = String(v.name || '').toLowerCase().replace(/[\s_-]/g, '');
        const fixed = new Set(['coursetitle','title','coursecode','code','units','semester','academicyear','yearlevel','programname','institutionname','departmentname']);
        if (fixed.has(key) || (key.includes('course') && key.includes('code')) || (key.includes('course') && key.includes('title'))) {
          return { ...v, aiConfig: { enabled: false } };
        }
        changed = true;
        return { ...v, aiConfig: { enabled } };
      });
    }
    if (Array.isArray(structure.loops)) {
      structure.loops = structure.loops.map((l) => {
        if (l.aiConfig && typeof l.aiConfig.enabled === 'boolean') return l;
        changed = true;
        return { ...l, aiConfig: { enabled: true } };
      });
    }
    if (changed) {
      await prisma.template.update({ where: { id: t.id }, data: { structure } });
      console.log(`Updated ${t.name} (${t.id})`);
    }
  }
  console.log('Backfill complete');
  await prisma.$disconnect();
}

if (require.main === module) backfillAiConfig().catch((e) => { console.error(e); process.exit(1); });

module.exports = { backfillAiConfig };
