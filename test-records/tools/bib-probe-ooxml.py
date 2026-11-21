#!/usr/bin/env python3
# READ-ONLY raw OOXML peek for the DOCX the app extractor could not open.
# Uses python stdlib zipfile+ElementTree only. No writes, no DB, no network.
import sys, zipfile, re
from xml.etree import ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
path = sys.argv[1]
with zipfile.ZipFile(path) as z:
    xml = z.read('word/document.xml')
root = ET.fromstring(xml)
body = root.find(W + 'body')

def para_text(p):
    return ''.join(t.text or '' for t in p.iter(W + 't'))

paras = [para_text(p) for p in body.iter(W + 'p')]
print('total paragraphs:', len(paras))
print('--- paragraphs with REFERENCE / BIBLIO / ADDITIONAL / SUPPLEMENT / WEEK ---')
for i, text in enumerate(paras):
    t = text.strip()
    if re.search(r'reference|biblio|additional|supplement|week|reading', t, re.I):
        print(f'[{i}] {t[:300]}')

print('\n--- table headers (first 2 rows of every table) ---')
for ti, tbl in enumerate(body.iter(W + 'tbl')):
    rows = tbl.findall(W + 'tr')
    print(f'TABLE {ti}: rows={len(rows)}')
    for ri, tr in enumerate(rows[:2]):
        cells = [''.join(t.text or '' for t in tc.iter(W + 't')) for tc in tr.findall(W + 'tc')]
        print(f'  r{ri}: {[c[:45] for c in cells]}')
