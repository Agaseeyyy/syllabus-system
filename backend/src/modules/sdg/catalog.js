const SDG_LABELS = [
  "No Poverty", "Zero Hunger", "Good Health and Well-being", "Quality Education",
  "Gender Equality", "Clean Water and Sanitation", "Affordable and Clean Energy",
  "Decent Work and Economic Growth", "Industry, Innovation and Infrastructure",
  "Reduced Inequalities", "Sustainable Cities and Communities", "Responsible Consumption and Production",
  "Climate Action", "Life Below Water", "Life on Land", "Peace, Justice and Strong Institutions",
  "Partnerships for the Goals",
];

const SDG_CATALOG = {
  id: "builtin-sdg", key: "sdg", scopeKey: "shared", programId: null,
  label: "Sustainable Development Goals", selectionMode: "multiple", revision: 1,
  archived: false, readOnly: true,
  options: SDG_LABELS.map((label, index) => ({ id: `SDG${index + 1}`, label: `SDG ${index + 1}: ${label}` })),
};

module.exports = { SDG_CATALOG };
