type ChoiceFieldIdentity = {
  name: string;
  binding?: string;
  choiceCatalogKey?: string;
};

export function getChoiceCatalogKey(field: ChoiceFieldIdentity): string | null {
  const configuredKey = field.choiceCatalogKey?.trim();
  if (configuredKey) return configuredKey;
  if (field.binding === "sdg_focus") return "sdg";

  const normalizedName = field.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!normalizedName) return null;

  const key = /^[a-z]/.test(normalizedName) ? normalizedName : `field_${normalizedName}`;
  return key.slice(0, 100);
}
