const AdmZip = require("adm-zip");
const { XMLParser, XMLBuilder } = require("fast-xml-parser");

const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const XML_OPTIONS = { preserveOrder: true, ignoreAttributes: false, trimValues: false,
  processEntities: false, commentPropName: "#comment", suppressEmptyNode: true };

function normalizeDocxJustification(buffer) {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry("word/settings.xml");
  if (!entry) return buffer;
  const tree = new XMLParser(XML_OPTIONS).parse(entry.getData().toString("utf8"));
  const root = tree.find(node => Object.entries(node[":@"] ?? {}).some(([name, value]) =>
    name.startsWith("@_xmlns:") && value === WORD_NAMESPACE));
  if (!root) return buffer;
  const namespace = Object.entries(root[":@"]).find(([name, value]) =>
    name.startsWith("@_xmlns:") && value === WORD_NAMESPACE)[0].slice(8);
  const settings = root[`${namespace}:settings`];
  if (!Array.isArray(settings)) return buffer;
  const compatName = `${namespace}:compat`;
  const flagName = `${namespace}:doNotExpandShiftReturn`;
  let compat = settings.find(node => Object.hasOwn(node, compatName));
  if (!compat) {
    compat = { [compatName]: [] };
    settings.push(compat);
  }
  const flags = compat[compatName].filter(node => Object.hasOwn(node, flagName));
  const value = flags[0]?.[":@"]?.[`@_${namespace}:val`];
  if (flags.length === 1 && (value === undefined || ["1", "true", "on"].includes(String(value)))) return buffer;
  compat[compatName] = compat[compatName].filter(node => !Object.hasOwn(node, flagName));
  compat[compatName].unshift({ [flagName]: [] });
  zip.updateFile("word/settings.xml", Buffer.from(new XMLBuilder(XML_OPTIONS).build(tree)));
  return zip.toBuffer();
}

module.exports = { normalizeDocxJustification };
