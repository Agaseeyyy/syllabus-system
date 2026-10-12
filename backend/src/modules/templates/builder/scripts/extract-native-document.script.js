// Serialize the document through ONLYOFFICE Document Builder's own document
// model. The native JSON carries styles, numbering, merged cells, and table
// grids that cannot be reconstructed reliably from flattened text.
var cfg = Argument;

builderJS.OpenFile(cfg.filePath);
try {
  var document = Api.GetDocument();
  var nativeJson = document.ToJSON(true, true, true, true, true, true);
  var nativeDocument = typeof nativeJson === "string" ? JSON.parse(nativeJson) : nativeJson;
  // Drawings live inside runs and are not part of the body's paragraph walk.
  // Capture their own content containers with the same ordinal the compiler
  // resolves through GetAllDrawingObjects. Images expose GetContent but throw.
  var bodyParagraphs = {};
  for (var bodyIndex = 0; bodyIndex < document.GetElementsCount(); bodyIndex++) {
    var bodyElement = document.GetElement(bodyIndex);
    if (bodyElement && typeof bodyElement.GetInternalId === "function") {
      bodyParagraphs[bodyElement.GetInternalId()] = bodyIndex;
    }
  }
  nativeDocument.drawingContents = [];
  var drawings = document.GetAllDrawingObjects();
  for (var drawingIndex = 0; drawingIndex < drawings.length; drawingIndex++) {
    var drawing = drawings[drawingIndex];
    var drawingContent = null;
    try { drawingContent = drawing.GetContent(); } catch (_imageError) {}
    if (!drawingContent) continue;
    var parentParagraph = drawing.GetParentParagraph();
    var parentBodyIndex = parentParagraph ? bodyParagraphs[parentParagraph.GetInternalId()] : undefined;
    if (parentBodyIndex === undefined) {
      var parentTable = drawing.GetParentTable ? drawing.GetParentTable() : null;
      for (var depth = 0; parentTable && depth < 32; depth++) {
        parentBodyIndex = bodyParagraphs[parentTable.GetInternalId()];
        if (parentBodyIndex !== undefined) break;
        parentTable = parentTable.GetParentTable ? parentTable.GetParentTable() : null;
      }
    }
    // Header/footer artwork stays outside the editable document map.
    if (parentBodyIndex === undefined) continue;
    var drawingJson = drawingContent.ToJSON(true, true);
    nativeDocument.drawingContents.push({
      drawingIndex: drawingIndex,
      bodyIndex: parentBodyIndex,
      content: typeof drawingJson === "string" ? JSON.parse(drawingJson) : drawingJson,
    });
  }
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify(nativeDocument) + "NATIVE_DOCUMENT_END");
} catch (e) {
  var message;
  try { message = String((e && e.message) || e); } catch (_error) { message = "unknown error"; }
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify({ openError: message }) + "NATIVE_DOCUMENT_END");
}
builderJS.CloseFile();
