"use strict";

const { pipeline } = require("@huggingface/transformers");
const { AppError } = require("../../../shared/utils/AppError");
const { DEFAULT_EMBEDDING_MODEL } = require("../utils/constants");

const MODEL = process.env.EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;

let extractor = null;
let loadingPromise = null;
const pendingSingleEmbeddings = new Map();

async function getExtractor() {
  if (extractor) return extractor;

  if (!loadingPromise) {
    loadingPromise = (async () => {
      try {
        extractor = await pipeline("feature-extraction", MODEL, {
          dtype: "fp32",
        });
        return extractor;
      } catch (err) {
        loadingPromise = null;
        throw new AppError(
          `Failed to load embedding model "${MODEL}": ${err.message}`,
          500,
        );
      }
    })();
  }

  return loadingPromise;
}

async function embedTexts(texts) {
  if (!texts || texts.length === 0) {
    return [];
  }

  const ext = await getExtractor();
  const embeddings = [];

  const BATCH_SIZE = 32;
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    try {
      const output = await ext(batch, { pooling: "mean", normalize: true });
      const dims = output.dims || [];
      const dim = dims.length > 1 ? dims[dims.length - 1] : Math.round(output.data.length / batch.length);
      for (let j = 0; j < batch.length; j++) {
        embeddings.push(Array.from(output.data.subarray(j * dim, (j + 1) * dim)));
      }
    } catch (_) {
      for (const text of batch) {
        const output = await ext(text, { pooling: "mean", normalize: true });
        embeddings.push(Array.from(output.data));
      }
    }
  }

  return embeddings;
}

async function embedOne(text) {
  let pending = pendingSingleEmbeddings.get(text);
  if (!pending) {
    pending = embedTexts([text]).then(results => results[0]);
    pendingSingleEmbeddings.set(text, pending);
    pending.finally(() => pendingSingleEmbeddings.delete(text)).catch(() => {});
  }
  return pending;
}

module.exports = {
  embedTexts,
  embedOne,
};
