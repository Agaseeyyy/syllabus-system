// Serialize the document through ONLYOFFICE Document Builder's own document
// model. The native JSON carries styles, numbering, merged cells, and table
// grids that cannot be reconstructed reliably from flattened text.
var cfg = Argument;
var canCloseFile = false;

builderJS.OpenFile(cfg.filePath);
try {
  var document = Api.GetDocument();
  var nativeJson = document.ToJSON(true, true, true, true, true, true);
  canCloseFile = true;
  var nativeDocument = typeof nativeJson === "string" ? JSON.parse(nativeJson) : nativeJson;
  var bodyParagraphs = {};
  for (var bodyIndex = 0; bodyIndex < document.GetElementsCount(); bodyIndex++) {
    var bodyElement = document.GetElement(bodyIndex);
    if (bodyElement && typeof bodyElement.GetInternalId === "function") {
      bodyParagraphs[bodyElement.GetInternalId()] = bodyIndex;
    }
  }
  // Drawings live inside runs and are not part of the body's paragraph walk.
  // Capture their own content containers with the same ordinal the compiler
  // resolves through GetAllDrawingObjects. Images expose no editable content.
  var drawings = document.GetAllDrawingObjects();
  var drawingOrdinalsById = {};
  for (var indexedDrawing = 0; indexedDrawing < drawings.length; indexedDrawing++) {
    try {
      var indexedDrawingJson = JSON.parse(drawings[indexedDrawing].ToJSON(false, true));
      var indexedDrawingId = Number(indexedDrawingJson.docPr && indexedDrawingJson.docPr.id);
      if (Number.isInteger(indexedDrawingId)) {
        var indexedOrdinals = drawingOrdinalsById[indexedDrawingId] || [];
        indexedOrdinals.push(indexedDrawing);
        drawingOrdinalsById[indexedDrawingId] = indexedOrdinals;
      }
    } catch (_drawingIndexError) {}
  }
  nativeDocument.drawingContents = [];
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
  // Installed Builder versions may not expose ApiDrawing.GetContent(). Shapes
  // still expose their text through GetDocContent(), so include it without
  // relying on a lossy outer drawing serializer.
  var shapes = document.GetAllShapes();
  for (var shapeIndex = 0; shapeIndex < shapes.length; shapeIndex++) {
    var shape = shapes[shapeIndex];
    var shapeJson;
    try { shapeJson = JSON.parse(shape.ToJSON(false, true)); } catch (_shapeJsonError) { continue; }
    var shapeDrawingId = Number(shapeJson.docPr && shapeJson.docPr.id);
    if (!Number.isInteger(shapeDrawingId)) continue;
    var shapeBodyIndex = findBodyIndexForDrawingId(shapeDrawingId);
    if (shapeBodyIndex === undefined) continue;
    var shapeDrawingOrdinals = drawingOrdinalsById[shapeDrawingId] || [];
    if (shapeDrawingOrdinals.length !== 1) {
      throw new Error("UNMAPPED_SHAPE_DRAWING_ID:" + shapeDrawingId + ":expected one matching document drawing, found " + shapeDrawingOrdinals.length);
    }
    var shapeDrawingIndex = shapeDrawingOrdinals[0];
    if (nativeDocument.drawingContents.some(function(item) { return item.drawingIndex === shapeDrawingIndex; })) continue;
    var shapeContent = null;
    try { shapeContent = shape.GetDocContent(); } catch (_shapeContentError) {}
    if (!shapeContent) continue;
    var shapeContentJson = shapeContent.ToJSON(true, true);
    nativeDocument.drawingContents.push({
      drawingIndex: shapeDrawingIndex,
      bodyIndex: shapeBodyIndex,
      content: typeof shapeContentJson === "string" ? JSON.parse(shapeContentJson) : shapeContentJson,
    });
  }

  function findBodyIndexForDrawingId(targetDrawingId) {
    for (var elementIndex = 0; elementIndex < document.GetElementsCount(); elementIndex++) {
      var element = document.GetElement(elementIndex);
      if (!element || typeof element.GetAllDrawingObjects !== "function") continue;
      var elementDrawings = element.GetAllDrawingObjects();
      for (var elementDrawingIndex = 0; elementDrawingIndex < elementDrawings.length; elementDrawingIndex++) {
        try {
          var elementDrawingJson = JSON.parse(elementDrawings[elementDrawingIndex].ToJSON(false, true));
          if (Number(elementDrawingJson.docPr && elementDrawingJson.docPr.id) === targetDrawingId) return elementIndex;
        } catch (_drawingJsonError) {}
      }
    }
    return undefined;
  }
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify(nativeDocument) + "NATIVE_DOCUMENT_END");
} catch (e) {
  var message;
  try { message = String((e && e.message) || e); } catch (_error) { message = "unknown error"; }
  console.log("NATIVE_DOCUMENT_START" + JSON.stringify({ openError: message }) + "NATIVE_DOCUMENT_END");
}
// The installed Builder runtime corrupts its V8 context when document ToJSON
// throws; closing that failed context causes a fatal process shutdown.
if (canCloseFile) builderJS.CloseFile();
