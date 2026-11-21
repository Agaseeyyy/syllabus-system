#!/usr/bin/env python3
"""Deterministic shape-count probe for mode-sweep contracts §§54/57/58.
Reads a job JSON (run-job.mjs output), raw proposal JSON, or a groups array and
prints per-field counts plus aggregate contract verdicts. Non-mutating.
"""
import json, re, sys

CANON_BOOKS_HEADING = '<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>Books</strong></span></p>'
CANON_LIST_OPEN = '<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt">'
CANON_ITEM_OPEN = '<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>'

def counts(s):
    if not isinstance(s, str):
        return {"type": type(s).__name__, "note": "non-string skipped"}
    return {
        "len": len(s),
        "ul": len(re.findall(r'<ul\b', s, re.I)),
        "ol": len(re.findall(r'<ol\b', s, re.I)),
        "li": len(re.findall(r'<li\b', s, re.I)),
        "data_list_style": len(re.findall(r'data-list-style\s*=', s, re.I)),
        "books_strong": len(re.findall(r'<strong>\s*books\s*</strong>', s, re.I)),
        "newlines": s.count('\n'),
        "table": len(re.findall(r'<table\b', s, re.I)),
        "thead": len(re.findall(r'<thead\b', s, re.I)),
        "tbody": len(re.findall(r'<tbody\b', s, re.I)),
        "th": len(re.findall(r'<th\b', s, re.I)),
        "td": len(re.findall(r'<td\b', s, re.I)),
        "center": len(re.findall(r'text-align\s*:\s*center', s, re.I)),
        "canon_books_heading": s.count(CANON_BOOKS_HEADING),
        "canon_list_open": s.count(CANON_LIST_OPEN),
        "canon_item_open": s.count(CANON_ITEM_OPEN),
    }

def centered_bold_titles(s):
    if not isinstance(s, str): return 0
    pat = re.compile(
        r'<p\b[^>]*text-align\s*:\s*center[^>]*>\s*(?:<span>\s*)?<(strong|b)\b>.*?</\1>\s*(?:</span>\s*)?</p>\s*(?:<table\b|<!--)',
        re.I | re.S)
    return len(pat.findall(s))

def centered_prose(s):
    """Count <p style=center> that is NOT an entirely-bold title (prose wrongly centered)."""
    if not isinstance(s, str): return 0
    n = 0
    for m in re.finditer(r'<p\b([^>]*)>(.*?)</p>', s, re.I | re.S):
        if not re.search(r'text-align\s*:\s*center', m.group(1), re.I): continue
        inner = re.sub(r'<(strong|b)\b[^>]*>.*?</\1>', '', m.group(2), flags=re.I | re.S)
        if re.search(r'\S', re.sub(r'<[^>]+>', '', inner)): n += 1
    return n

def analyze(groups):
    fields = {}
    agg = {"books_fields": 0, "canonical_books_fields": 0, "plain_books_fields": 0,
           "rubric_fields": 0, "rubric_tables": 0, "rubric_center_ok": 0,
           "centered_titles_total": 0, "centered_prose_total": 0}
    for g in groups:
        target = str(g.get("targetSection") or g.get("key") or "?")
        ch = g.get("changes")
        texts = []
        if isinstance(ch, str):
            texts.append((target, ch))
        elif isinstance(ch, list):
            for c in ch:
                if isinstance(c, dict):
                    key = str(c.get("key") or target)
                    val = c.get("text", c.get("value", c.get("content", c.get("newValue", c.get("after", c.get("html", ""))))))
                    if isinstance(val, str): texts.append((key, val))
                    else: texts.append((key, json.dumps(val, ensure_ascii=False)))
                elif isinstance(c, str):
                    texts.append((target, c))
        elif isinstance(ch, dict):
            texts.append((target, json.dumps(ch, ensure_ascii=False)))
        for key, text in texts:
            c = counts(text)
            c["centered_bold_titles_before_table"] = centered_bold_titles(text)
            c["centered_prose_not_title"] = centered_prose(text)
            fields.setdefault(key, []).append(c)
            if re.search(r'<strong>\s*books\s*</strong>', text, re.I):
                agg["books_fields"] += 1
                if c["canon_books_heading"] and c["canon_list_open"] and c["li"] and c["data_list_style"]:
                    agg["canonical_books_fields"] += 1
                elif c["newlines"] and not c["ul"]:
                    agg["plain_books_fields"] += 1
            if c["table"] or c["thead"]:
                agg["rubric_fields"] += 1
                agg["rubric_tables"] += c["table"]
                if c["th"] and c["center"] and c["centered_bold_titles_before_table"]:
                    agg["rubric_center_ok"] += 1
            agg["centered_titles_total"] += c["centered_bold_titles_before_table"]
            agg["centered_prose_total"] += c["centered_prose_not_title"]
    # Keep only concise summary per field: dedupe identical count dicts
    compact = {}
    for k, v in fields.items():
        uniq = []
        for item in v:
            if item not in uniq: uniq.append(item)
        compact[k] = uniq if len(uniq) > 1 else uniq[0]
    return {"groups": len(groups), "fields": compact, "aggregate": agg}

def main():
    d = json.load(open(sys.argv[1]))
    groups = None
    if isinstance(d, list): groups = d
    elif "final" in d:
        f = d["final"] or {}
        groups = (f.get("result", {}).get("proposal", {}).get("groups") or f.get("proposal", {}).get("groups"))
    elif "groups" in d: groups = d["groups"]
    elif "proposal" in d: groups = d["proposal"].get("groups")
    print(json.dumps({"source": sys.argv[1], "groups_found": len(groups or []),
                      "analysis": analyze(groups or [])}, indent=2, ensure_ascii=False))

if __name__ == "__main__": main()
