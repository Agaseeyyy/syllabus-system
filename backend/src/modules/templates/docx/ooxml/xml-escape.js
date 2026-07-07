// Escapes the four characters that would otherwise break an OOXML text node
// or attribute value: `& < > "`. Single quotes are intentionally not escaped
// because OOXML attributes in this codebase are always wrapped in double quotes.
function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { escXml };
