#!/usr/bin/env node
"use strict";

/**
 * Import-shape sweep: detects require/export mismatches that crash only
 * when the bad path executes (like the AppError-is-not-a-constructor bug).
 *
 * Checks, per requiring file:
 *  A) const X = require(p) where p exports a plain object, and the file
 *     calls `new X(...)` or `X(...)`  -> X is a namespace, not a constructor.
 *  B) const { A } = require(p) where p exports a class/function directly
 *     -> A is undefined at call time.
 *  C) const { A } = require(p) where A is not in p's named exports.
 *  D) const X = require(p).A where A is not in p's named exports.
 *
 * Resolution: reads the target file's `module.exports = ...` statement
 * text. Follows re-export chains (`module.exports = require("./other")`).
 * No app code is executed.
 */

const fs = require("fs");
const path = require("path");

const ROOTS = process.argv.slice(2);
if (!ROOTS.length) {
  console.error("usage: node tmp-import-shape-sweep.js <dir> [dir...]");
  process.exit(2);
}

// --- collect files ---------------------------------------------------------
const files = [];
(function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === "generated" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".js") || e.name.endsWith(".mjs")) files.push(p);
  }
})(...ROOTS.map((r) => path.resolve(r)));

// --- export-shape analysis -------------------------------------------------
// Returns { kind: 'object', names: [...] } | { kind: 'callable', name } |
// { kind: 'unknown' }.
const shapeCache = new Map();

function resolveFile(spec, fromFile) {
  if (!spec.startsWith(".")) return null; // bare/ package spec: skip
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const c of [base, base + ".js", base + ".mjs", base + ".cjs", path.join(base, "index.js")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function exportShape(file, depth = 0) {
  if (depth > 5) return { kind: "unknown" };
  if (shapeCache.has(file)) return shapeCache.get(file);
  let shape = { kind: "unknown" };
  try {
    const src = fs.readFileSync(file, "utf8");
    // Re-export chain: module.exports = require("./x")
    const reexp = /module\.exports\s*=\s*require\(\s*["']([^"']+)["']\s*\)/.exec(src);
    if (reexp) {
      const t = resolveFile(reexp[1], file);
      shape = t ? exportShape(t, depth + 1) : { kind: "unknown" };
    } else {
      // Balanced-brace extraction of the module.exports expression.
      const eqIdx = src.indexOf("module.exports");
      let rhs = "";
      if (eqIdx >= 0) {
        const after = src.slice(src.indexOf("=", eqIdx) + 1).trimStart();
        if (after.startsWith("{")) {
          let d = 0, end = -1;
          for (let i = 0; i < after.length; i++) {
            const c = after[i];
            if (c === "{") d++;
            else if (c === "}") { d--; if (d === 0) { end = i; break; } }
          }
          if (end > 0) rhs = after.slice(0, end + 1);
        } else {
          rhs = after.split(/[;\n]/)[0].trim();
        }
      }

      const names = new Set();
      let hasSpread = false;
      if (/^\{/.test(rhs)) {
        // Strip strings, then // comments: a comment line followed by an
        // entry otherwise merges into one comma-part and the entry is lost.
        const inner0 = rhs.slice(1, -1).replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
        const inner = inner0.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
        if (/\.\.\./.test(inner)) hasSpread = true;
        for (const part of inner.split(",")) {
          const p = part.trim().replace(/^(?:module\.)?exports\./, "");
          if (!p) continue;
          // shorthand: foo
          let m = /^([A-Za-z_$][\w$]*)$/.exec(p);
          if (m) { names.add(m[1]); continue; }
          // key: value (key may be quoted)
          m = /^(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))\s*:/.exec(p);
          if (m) { names.add(m[1] ?? m[2] ?? m[3]); continue; }
          // "str" from stripped strings — skip
        }
        shape = hasSpread ? { kind: "object", names: null } : { kind: "object", names };
      } else if (/^(class|function)\b/.test(rhs) || /^[A-Za-z_$][\w$]*$/.test(rhs)) {
        shape = { kind: "callable" };
      } else if (/^Object\.assign/.test(rhs)) {
        shape = { kind: "object", names: null };
      }
      // Property assignments after the literal: exports.foo = / module.exports.foo =
      for (const pm of src.matchAll(/(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=/g)) {
        if (shape.kind === "object" && shape.names) shape.names.add(pm[1]);
        else if (shape.kind !== "object") shape = { kind: "object", names: new Set([pm[1]]) };
        else if (shape.names === null && shape.kind === "object") {
          // spread object plus props: names unknowable, keep null
        }
      }
    }
  } catch {
    shape = { kind: "unknown" };
  }
  shapeCache.set(file, shape);
  return shape;
}

// --- require-site analysis -------------------------------------------------
// Find every require with its binding: plain, destructured, property access.
const findings = [];
const seen = new Set();

function checkFile(file) {
  const src = fs.readFileSync(file, "utf8");
  const reqRe = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*["']([^"']+)["']\s*\)(?:\.([A-Za-z_$][\w$]*))?/g;
  const destrRe = /(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g;

  for (const m of src.matchAll(reqRe)) {
    const [, binding, spec, prop] = m;
    const target = resolveFile(spec, file);
    if (!target) continue;
    const shape = exportShape(target);
    const usedAsCtor = new RegExp(`new\\s+${binding}\\s*\\(`).test(src);
    const called = new RegExp(`(?<![.\\w$])${binding}\\s*\\(`).test(src);

    if (prop) {
      if (shape.kind === "callable") {
        // require("./x").prop on a callable export: usually a static or proto
        // only flag when the class file has no static member named prop
        continue;
      }
      if (shape.kind === "object" && shape.names && !shape.names.has(prop)) {
        add(file, m.index, `require("${spec}").${prop}: "${prop}" is not exported by ${path.relative(process.cwd(), target)}`, src);
      }
      continue;
    }

    if (shape.kind === "object") {
      if (usedAsCtor || called) {
        add(file, m.index, `const ${binding} = require("${spec}") binds a namespace object, but the file calls ${usedAsCtor ? `new ${binding}(` : `${binding}(`}`, src);
      }
    } else if (shape.kind === "callable" && shape.names === undefined) {
      // callable export bound without destructure is fine
    }
  }

  for (const m of src.matchAll(destrRe)) {
    const namesRaw = m[1];
    const spec = m[2];
    const target = resolveFile(spec, file);
    if (!target) continue;
    const shape = exportShape(target);
    const wanted = [...namesRaw.split(",")].map((s) => /([A-Za-z_$][\w$]*)/.exec(s.trim())?.[1]).filter(Boolean);

    if (shape.kind === "callable") {
      add(file, m.index, `const { ${wanted.join(", ")} } = require("${spec}") destructures a callable export (class/function); members are undefined`, src);
    } else if (shape.kind === "object" && shape.names) {
      for (const w of wanted) {
        if (!shape.names.has(w)) {
          add(file, m.index, `require("${spec}"): "${w}" is not in its exports [${[...shape.names].join(", ")}]`, src);
        }
      }
    }
  }
}

function add(file, idx, msg, src) {
  const line = src.slice(0, idx).split("\n").length;
  const key = file + ":" + line + ":" + msg;
  if (seen.has(key)) return;
  seen.add(key);
  findings.push({ file, line, msg });
}

for (const f of files) {
  try {
    checkFile(f);
  } catch (e) {
    console.error(`read fail ${f}: ${e.message}`);
  }
}

for (const { file, line, msg } of findings) {
  console.log(`${path.relative(process.cwd(), file)}:${line}  ${msg}`);
}
console.log(`\nscanned ${files.length} files; ${findings.length} finding(s)`);
process.exit(findings.length ? 1 : 0);
