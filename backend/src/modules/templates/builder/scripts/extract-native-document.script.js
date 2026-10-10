// Serialize the document through ONLYOFFICE Document Builder's own document
// model. The native JSON carries styles, numbering, merged cells, and table
// grids that cannot be reconstructed reliably from flattened text.
var cfg = Argument;

builderJS.OpenFile(cfg.filePath);
try {
  var document = Api.GetDocument();
  var nativeJson = document.ToJSON(true, true, true, true, true, true);
  var nativeDocument = typeof nativeJson === "string" ? JSON.parse(nativeJson) : nativeJson;
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify(nativeDocument) + "NATIVE_DOCUMENT_END");
} catch (e) {
  var message;
  try { message = String((e && e.message) || e); } catch (_error) { message = "unknown error"; }
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify({ openError: message }) + "NATIVE_DOCUMENT_END");
}
builderJS.CloseFile();
