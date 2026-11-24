# License / source note — Zenodo OA ToC enrichment

- **Work:** *Full-Stack Web Development: A Comprehensive Guide* — Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Indo-continental Academic Publishers, 2025.
- **OA deposit:** Zenodo record `17797671` (concept record `17797670`), DOI `10.5281/zenodo.17797671`; catalog row also carries `https://doi.org/10.5281/zenodo.17797670`.
- **License:** **CC BY 4.0** (`metadata.license.id = "cc-by-4.0"`, `https://creativecommons.org/licenses/by/4.0/`); `metadata.access_right = "open"`. Verified fresh via `https://zenodo.org/api/records/17797671` (response saved as `zenodo-record-17797671.json`).
- **File fetched:** `cprint-Full-Stack Web Development A Comprehensive Guide.pdf`, `https://zenodo.org/api/records/17797671/files/cprint-Full-Stack%20Web%20Development%20A%20Comprehensive%20Guide.pdf/content`, 709159 bytes, `md5:15df1d3abda56a8b5b70ce1fe1103b42` (both verified locally).
- **Extraction:** `pdftotext -layout` → `FullStackZenodo.txt` (299 lines). INDEX begins at line 154. `toc-lines.json` holds the 72 verbatim chapter/section lines with layout page ranges removed; `extract-toc.cjs` reproduces the selection.
- **Attribution:** the source is credited inline in every generated citation by `backend/src/modules/ai/references/catalog-format.js` (publisher, year, title, DOI URL); the CC BY 4.0 URL is stored in `rawData.enrichment.licenseUrl`. No text beyond the book's own index was added; no chapter prose was invented.
- **Not used:** EJS/event-loop/non-blocking/CommonJS/partials — all occur **0** times in the extracted PDF. Weeks 7–8 must stay empty under the unchanged guard.
