require("dotenv").config();
const {
  ingestContentForBooks,
} = require("../src/modules/book-sync/services/bookSync.service");

(async () => {
  for (let i = 0; i < 100; i++) {
    const result = await ingestContentForBooks({ batchSize: 20 });
    console.log(`Batch ${i + 1}: ${JSON.stringify(result)}`);
    if (result.booksIngested === 0) break;
  }
  console.log("DONE");
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
