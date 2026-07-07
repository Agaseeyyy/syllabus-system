const coreValuesTransformer = require('./field-transformers/core-values-transformer');

// Registry shape: fieldName → Array<{ beforeHtmlToOoxml?, paragraphPPr? }>
// Each entry holds an ordered list of transformer objects. A transformer may
// provide either or both hooks:
//   - beforeHtmlToOoxml(html): string
//       Runs before cheerio parses the HTML. Used to normalise / split the
//       raw HTML (e.g. turning `<br/>` separated text into separate paragraphs).
//   - paragraphPPr($, el): string
//       Runs per `<p>` element to contribute a `<w:pPr>` fragment. Multiple
//       transformers' fragments are concatenated.
const transformers = new Map();

function defaultTransformers() {
  return {
    beforeHtmlToOoxml: coreValuesTransformer.transformCoreValuesHtml,
    paragraphPPr: coreValuesTransformer.getCoreValuesParagraphPPr,
  };
}

// Register a transformer (or list of transformers) for a field.
// `transformer` may be either a single transformer object or an array of them.
// Later calls append; to replace, clear the entry first with
// `registerFieldTransformer(name, [])` then re-register.
function registerFieldTransformer(fieldName, transformer) {
  if (!fieldName) return;
  const existing = transformers.get(fieldName) || [];
  const incoming = Array.isArray(transformer) ? transformer : [transformer];
  transformers.set(fieldName, existing.concat(incoming));
}

// Returns the list of transformers registered for `fieldName`. Returns an
// empty array when nothing is registered, so callers can safely iterate.
function getTransformersForField(fieldName) {
  if (!fieldName) return [];
  return transformers.get(fieldName) || [];
}

// Seed the default registry. Kept separate so tests can require this module
// without immediately registering defaults if desired.
registerFieldTransformer('core_values', defaultTransformers());

module.exports = {
  registerFieldTransformer,
  getTransformersForField,
};
