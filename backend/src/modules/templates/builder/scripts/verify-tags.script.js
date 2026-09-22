/*
 * verify-tags.script.js — post-compile check that every expected slot tag
 * exists in the compiled DOCX. Prints a VERIFY_RESULT: line the Node side
 * parses in compileTemplateDocument.
 *
 * Argument payload: { compiledPath: string, expectedTags: [string] }
 */
var cfg = Argument;
builderJS.OpenFile(cfg.compiledPath);
var doc = Api.GetDocument();
var missing = [];
for (var i = 0; i < cfg.expectedTags.length; i++) {
  var tag = cfg.expectedTags[i];
  var found = doc.GetContentControlsByTag(tag);
  if (!found || found.length === 0) {
    missing.push(tag);
  }
}
console.log("VERIFY_RESULT:" + JSON.stringify({ missing: missing, foundCount: cfg.expectedTags.length - missing.length }));
builderJS.CloseFile();
