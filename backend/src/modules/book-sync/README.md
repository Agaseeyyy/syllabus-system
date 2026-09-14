# Book Sync & Catalog Ingestion Module

Multi-source book synchronization, MARC metadata enrichment, and RAG vector chunking engine for the Syllabus System.

---

## 1. Supported Book Sources

| Source | Identifier | Strategy | Content Type |
| :--- | :--- | :--- | :--- |
| **CSPC Library (Koha)** | `CSPC_LIBRARY` | Catalog Batch REST API | On-campus physical textbooks, theses, and serials with live call numbers & Table of Contents. |
| **OpenAlex** | `OPEN_ALEX` | Curriculum Keyword Search | Global peer-reviewed academic books, monographs, and research literature. |
| **OAPEN** | `OAPEN` | Repository Ingestion | Free, peer-reviewed Open Access academic textbooks. |

---

## 2. Ingestion & RAG Pipeline

```
1. Course Keyword Generation
   └── Derives academic search topics from active courses using AI (Gemma/Gemini).

2. Multi-Source Ingestion
   ├── Koha: Batches newest library acquisitions via REST API + extracts deep MARC21 metadata.
   ├── OpenAlex: Queries OpenAlex REST API using curriculum keywords.
   └── OAPEN: Ingests open-access academic textbooks.

3. Database Upsert & Deduplication (`prisma.book`)
   ├── Deduplicates records by ISBN-13, ISBN-10, and Title.
   ├── Enforces 5-year recency policy (MAX_BOOK_AGE_YEARS = 5).
   └── Merges source tags (e.g. ["OPEN_ALEX", "CSPC_LIBRARY"]).

4. RAG Vector Enrichment (`prisma.bookChunk`)
   ├── Ingests Table of Contents (MARC 505) & Summaries (MARC 520) into chunked text.
   └── Computes 384-dimensional vector embeddings (`vector(384)`) for semantic syllabus matching.
```

---

## 3. Manual CLI Runner (`scripts/run-book-sync.js`)

Trigger book synchronization, targeting, or standalone enrichment manually without waiting for the nightly cron.

### Basic Usage:
```bash
node scripts/run-book-sync.js [options]
# or
bun scripts/run-book-sync.js [options]
```

### Common CLI Examples:

#### A. Source Selection:
```bash
# Sync only from CSPC Koha Library
node scripts/run-book-sync.js --sources=cspc

# Sync 20 pages (2,000 items) from Koha catalog
node scripts/run-book-sync.js --sources=koha --koha-pages=20

# Sync only OpenAlex with specific search keywords
node scripts/run-book-sync.js --sources=openalex --queries="machine learning,database systems"

# Sync only OAPEN open-access textbooks
node scripts/run-book-sync.js --sources=oapen

# Sync all sources (OpenAlex + OAPEN + Koha)
node scripts/run-book-sync.js --all
```

#### B. Course-Specific Targeting:
```bash
# Generate keywords and sync books specifically for one course
node scripts/run-book-sync.js --course="web systems"
```

#### C. Standalone Enrichment Tasks:
```bash
# Fast sync (skips all description/embedding steps)
node scripts/run-book-sync.js --sources=openalex --no-enrich

# Only backfill vector embeddings for chunks missing them
node scripts/run-book-sync.js --embeddings

# Only backfill missing book descriptions
node scripts/run-book-sync.js --descriptions

# Only run RAG content chunk ingestion
node scripts/run-book-sync.js --ingest

# Only run short content rechunking
node scripts/run-book-sync.js --rechunk
```

---

## 4. CLI Flags Reference

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--sources=...` | Comma-separated sources (`openalex`, `oapen`, `cspc` or `koha`). | `openalex,oapen` |
| `--all` | Syncs all available sources. | `false` |
| `--koha-pages=N` | Max pages to fetch from Koha catalog (100 items/page). | `10` |
| `--koha-per-page=N` | Number of items per Koha API page. | `100` |
| `--course="..."` | Limit keyword generation to a single matching course. | `null` |
| `--queries="..."` | Override search queries sent to OpenAlex. | `null` (AI-derived) |
| `--no-enrich` | Skip description backfill, rechunking, and embeddings. | `false` |
| `--embeddings` | Run only vector embedding backfill. | `false` |
| `--descriptions` | Run only description backfill. | `false` |
| `--ingest` | Run only RAG content chunk ingestion. | `false` |
| `--search-enrich` | Run only search metadata enrichment. | `false` |
| `--rechunk` | Run only short-content rechunking. | `false` |
| `--help`, `-h` | Display the CLI help menu. | `false` |

---

## 5. Automated Nightly Cron Job

The file [`book-sync.job.js`](./book-sync.job.js) schedules the background job:
- **Schedule**: `0 3 * * *` (3:00 AM Asia/Manila every night).
- **Execution**:
  1. Purges stale books exceeding `MAX_BOOK_AGE_YEARS`.
  2. Generates keywords from active curricula.
  3. Ingests books from OpenAlex and OAPEN. Koha is manual-only — the admin
     "Full catalog scan" is a resumable cursor sweep, and the cron never
     competes with a running scan for the library server.
  4. Enriches descriptions and generates vector embeddings.

---

## 6. Required Environment Variables

Configure these in your backend `.env`:

```env
# Enable nightly cron job
ENABLE_BOOK_SYNC=true

# CSPC Koha Library production URL
OFFICIAL_LIBRARY_URL=https://library.cspc.edu.ph

# User-Agent for academic research requests
OPEN_LIBRARY_USER_AGENT="SyllabusSystem/1.0 (academic research)"
```
