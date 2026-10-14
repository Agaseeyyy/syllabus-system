/* Usage: node backend/scripts/test-ai-archived-content.cjs <run>/results.json
 * Adds content assertions to the saved evidence; never applies a proposal.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { parse, render, textOf, descendants, tableGrid } = require('../src/modules/ai/generation/operation-document');
const root = path.resolve(__dirname, '../..');
const file = path.resolve(process.argv[2] || 'test-results/ai-archived-prompts-complete/results.json');
const data = JSON.parse(fs.readFileSync(file));
const ids = new Set('068 069 070 071 072 073 075 076 077 078 079 080 081 083 084 085 090 091 092 093 094 095 096 101 102 103 107 110 111 112 113 114 119 120 121'.split(' ').map(id => `P${id}`));
const fixtures = new Map();
for (const row of data.results.filter(row => ids.has(row.id))) {
  const dir = row.sourceRun ? path.join(root, 'test-results', row.sourceRun) : path.dirname(file);
  if (!fixtures.has(dir)) fixtures.set(dir, fs.readdirSync(dir).filter(name => name.startsWith('fixture-') && name.endsWith('.json')).map(name => JSON.parse(fs.readFileSync(path.join(dir, name)))));
}
const checks = [];
const equal = (label, actual, expected) => { assert.deepEqual(actual, expected, label); checks.push(label); };
const requireThat = (label, condition) => { assert.ok(condition, label); checks.push(label); };
function skeleton(node) {
  return node.nodeName === '#text' ? null : [node.nodeName, node.attrs || [], (node.childNodes || []).map(skeleton).filter(Boolean)];
}
function cells(table) { return tableGrid(table).cells.map(cell => render(cell.node)); }
function singleRange(before, after, find) {
  const a = parse(before), b = parse(after);
  equal('HTML wrappers and styling retained', skeleton(b), skeleton(a));
  const old = textOf(a), updated = textOf(b), start = old.indexOf(find), end = start + find.length;
  requireThat('Exact requested range exists once', start >= 0 && start === old.lastIndexOf(find));
  equal('All text before selected range unchanged', updated.slice(0, start), old.slice(0, start));
  requireThat('All text after selected range unchanged', updated.endsWith(old.slice(end)));
  requireThat('Selected text actually changed', old !== updated);
  const oldCells = descendants(a, 'td'), newCells = descendants(b, 'td');
  oldCells.forEach((cell, index) => {
    if (!textOf(cell).includes(find)) equal('Unselected cell markup unchanged', render(newCells[index]), render(cell));
  });
}
const ranges = {
  P078: 'Systematically extracts and critically evaluates research problems, solutions, and recommendations; clearly exposes literature gaps.',
  P079: 'Diary is exhaustively detailed with accurate metadata; Map is visually stellar, logically structured, representing complex linkages.',
  P080: 'Writing is highly formal, cohesive, and perfectly structured; complete and flawless citation of all 20 sources in exact ACM style.',
  P090: 'clearly exposes literature gaps.',
  P091: 'Map is visually stellar, logically structured, representing complex linkages.',
  P092: 'complete and flawless citation of all 20 sources in exact ACM style.',
  P094: 'Both Diary and Map are missing, highly sparse, or completely fail to show any logical connections or data.',
};
for (const row of data.results.filter(row => ids.has(row.id))) {
  checks.length = 0;
  try {
    if (['P096', 'P103'].includes(row.id)) {
      // These reconstructed fixtures have an existing CO3 and numeric rating
      // columns respectively. Their original prompts require clarification.
      requireThat('Conflicting or absent fixture labels produce clarification', row.outcome === 'clarification-returned' || row.job?.result?.proposal?.requiresClarification);
      row.contentAuditNote = 'The saved input conflicts with the prompt; clarification is the expected result.';
    } else {
      const dir = row.sourceRun ? path.join(root, 'test-results', row.sourceRun) : path.dirname(file);
      const fixture = fixtures.get(dir).find(fixture => fixture.id === row.fixtureId);
      requireThat('Original input fixture found', fixture);
      const before = fixture.contents;
      const suggestion = row.job?.result?.suggestion;
      requireThat('Server returned a proposal', suggestion && row.job?.result?.proposal);
      requireThat('No unrequested sections proposed', Object.keys(suggestion).every(key => row.keys.includes(key)));
      const key = row.keys[0], a = before[key], b = suggestion[key];
      requireThat('Requested section returned', b !== undefined);
      const at = typeof a === 'string' ? descendants(parse(a), 'table') : [];
      const bt = typeof b === 'string' ? descendants(parse(b), 'table') : [];
      if (at.length) equal('Table count preserved', bt.length, at.length);
      if (['P068', 'P069', 'P070', 'P071', 'P072', 'P073', 'P075', 'P076', 'P084'].includes(row.id)) {
        const targets = row.id === 'P072' ? [0, 1, 2, 3] : [['P068', 'P069', 'P073'].includes(row.id) ? 3 : 2];
        at.forEach((table, i) => { if (!targets.includes(i)) equal('Unselected table byte-for-byte unchanged', render(bt[i]), render(table)); });
        for (const i of targets) {
          const ar = tableGrid(at[i]).rows.map(render), br = tableGrid(bt[i]).rows.map(render);
          if (row.id === 'P068') equal('Only first criterion removed', br, [...ar.slice(0, 2), ...ar.slice(3)]);
          else if (row.id === 'P069') equal('Only first criterion moved to end', br, [...ar.slice(0, 2), ...ar.slice(3), ar[2]]);
          else if (row.id === 'P070') {
            equal('All rows below merged header unchanged', br.slice(1), ar.slice(1));
            const grid = tableGrid(bt[i]);
            equal('Split header has six physical cells', grid.cells.filter(cell => cell.row === 0).length, 6);
            equal('Header wording retained', textOf(grid.rows[0]), textOf(tableGrid(at[i]).rows[0]));
          } else {
            const removed = row.id === 'P073';
            const expected = removed ? [...ar.slice(0, 2), ...ar.slice(3)] : ar;
            const addedIndex = row.id === 'P084' ? br.length - 2 : br.length - 1;
            equal('Existing rows unchanged and in order', br.filter((_, index) => index !== addedIndex), expected);
            const newCells = tableGrid(bt[i]).cells.filter(cell => cell.row === addedIndex).map(cell => textOf(cell.node));
            equal('Criterion label correct', newCells[0], row.id === 'P084' ? 'Research Reproducibility' : 'Timeliness');
            requireThat('Every rating has a descriptor', newCells.slice(1, - (row.id === 'P084' ? 0 : 1) || undefined).every(text => text.trim()));
            if (row.id === 'P075') equal('Requested score blank', newCells.at(-1), '');
            if (row.id === 'P076') equal('Score placeholder preserved', newCells.at(-1), '____ / 20');
            if (row.id === 'P084') {
              const grid = tableGrid(bt[i]);
              for (let column = 0; column < grid.width; column++) {
                const previous = descendants(grid.grid[addedIndex - 1][column].node, 'p')[0];
                const added = descendants(grid.grid[addedIndex][column].node, 'p')[0];
                equal('New criterion inherits neighboring paragraph and font styles', skeleton(added), skeleton(previous));
              }
            }
          }
        }
      } else if (ranges[row.id]) {
        singleRange(a, b, ranges[row.id]);
        if (['P080', 'P092'].includes(row.id)) requireThat('20 sources and ACM retained', textOf(parse(b)).includes('20 sources') && textOf(parse(b)).includes('ACM'));
      } else if (['P077', 'P081', 'P093'].includes(row.id)) {
        const [from, to] = row.id === 'P077' ? ['MIDERM PROJECT', 'MIDTERM PROJECT'] : ['Literature Depth', 'Literature Coverage'];
        equal('Exact requested substitution only', b, a.replace(from, to));
      } else if (['P083', 'P120'].includes(row.id)) {
        at.forEach((table, i) => { if (i !== 2) equal('Other rubric unchanged', render(bt[i]), render(table)); });
        const ac = cells(at[2]), bc = cells(bt[2]);
        equal('Cell count unchanged', bc.length, ac.length);
        const changed = ac.map((cell, i) => cell !== bc[i] ? i : -1).filter(i => i >= 0);
        equal('Exactly one descriptor changed', changed.length, 1);
        const cell = tableGrid(at[2]).cells[changed[0]];
        const grid = tableGrid(at[2]);
        requireThat('Content criterion rating 5 is the changed cell', textOf(grid.grid[cell.row][0].node) === 'Content' && cell.column === 1);
        equal('Descriptor styling retained', skeleton(parse(bc[changed[0]])), skeleton(parse(ac[changed[0]])));
        requireThat('Computing proposal wording present', /computing research (proposal|problem)/i.test(textOf(parse(bc[changed[0]]))));
      } else if (row.id === 'P085') {
        at.forEach((table, i) => { if (i) equal('Other rubric unchanged', render(bt[i]), render(table)); });
        const ag = tableGrid(at[0]), bg = tableGrid(bt[0]);
        equal('One column added', bg.width, ag.width + 1);
        equal('Rows unchanged', bg.rows.length, ag.rows.length);
        equal('Rating group spans new level', bg.grid[0].at(-1).node, bg.grid[0][1].node);
        equal('New rating label is zero', textOf(bg.grid[1].at(-1).node), '0');
        for (let r = 1; r < ag.rows.length; r++) for (const cell of ag.cells.filter(cell => cell.row === r)) {
          equal('Existing cell wording retained', textOf(bg.grid[r][cell.column].node), textOf(cell.node));
        }
        for (let r = 2; r < ag.rows.length - 1; r++) requireThat('Level zero descriptor present', textOf(bg.grid[r].at(-1).node).trim());
      } else if (Array.isArray(a)) {
        if (row.id === 'P095') {
          requireThat('At least three appended rows', b.length >= a.length + 3);
          equal('Existing rows byte-for-byte unchanged', b.slice(0, a.length), a);
        } else if (row.id === 'P110') equal('Only Week 1 deleted', b, a.slice(1));
        else {
          equal('Row count unchanged', b.length, a.length);
          const allowed = row.id === 'P114' ? [[0, 'desired_learning_outcomes'], [1, 'teaching_and_learning_activities']] : [[row.id === 'P102' ? 1 : 0, row.id === 'P102' ? 'course_outcome' : row.id === 'P101' ? 'content_area' : 'desired_learning_outcomes']];
          a.forEach((old, i) => {
            for (const field of new Set([...Object.keys(old), ...Object.keys(b[i])])) {
              if (allowed.some(([index, name]) => i === index && field === name)) requireThat('Requested cell changed', b[i][field] !== old[field]);
              else equal('Unselected cell unchanged', b[i][field], old[field]);
            }
          });
          if (row.id === 'P101') equal('Exact new topic wording', b[0].content_area, 'Orientation and Python fundamentals');
          if (row.id === 'P113') {
            const beforeText = textOf(parse(a[0].desired_learning_outcomes));
            singleRange(a[0].desired_learning_outcomes, b[0].desired_learning_outcomes, beforeText.slice('Introduction unchanged.'.length));
          }
        }
      } else if (row.id === 'P107') equal('Consultation day replacement only', b, a.replace('Friday', 'Monday'));
      else if (['P111', 'P119'].includes(row.id)) {
        requireThat('Original content retained', b.startsWith(a) || row.id === 'P119' && b.replace('\nVerify each research claim against its cited source.', '') === a);
        requireThat('Requested new content present', row.id === 'P111' ? /weekly Python practice/i.test(textOf(parse(b))) : /[Vv]erify each research claim against its cited source/.test(textOf(parse(b))));
      } else if (['P112', 'P121'].includes(row.id)) {
        const full = 'Students evaluate computing research evidence, identify clearly supported literature gaps, document traceable sources & explain the rationale for each methodological choice using observable evidence from the reviewed studies rather than relying on vague statements.';
        singleRange(a, b, full);
        requireThat('Evidence, gaps, sources and methodology retained', ['evidence', 'gap', 'source', 'methodolog'].every(word => textOf(parse(b)).toLowerCase().includes(word)));
      } else throw new Error('No case-specific assertions defined.');
    }
    row.regressionContentResult = 'matched-existing-predicates';
    row.regressionContentChecks = [...new Set(checks)];
    delete row.contentAuditFailure;
  } catch (error) {
    row.regressionContentResult = 'existing-predicate-failed';
    row.regressionContentChecks = [...new Set(checks)];
    row.contentAuditFailure = error.message.slice(0, 1200);
  }
  console.log(JSON.stringify({ id: row.id, result: row.regressionContentResult, failure: row.contentAuditFailure?.split('\n')[0] }));
}
fs.writeFileSync(file, JSON.stringify(data, null, 2));
process.exitCode = data.results.some(row => ids.has(row.id) && row.regressionContentResult === 'existing-predicate-failed') ? 1 : 0;
