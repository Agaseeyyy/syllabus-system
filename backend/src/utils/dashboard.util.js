/**
 * Recursively calculates { total, filled } for any data structure.
 */
const getCompletionStats = (value) => {
  if (value === null || value === undefined) return { total: 1, filled: 0 };
  if (typeof value === "string")
    return { total: 1, filled: value.trim().length > 0 ? 1 : 0 };
  if (typeof value === "number" || typeof value === "boolean")
    return { total: 1, filled: 1 };

  // Extract values to iterate over
  const items = Array.isArray(value) ? value : Object.values(value);

  // Treat completely empty arrays/objects as a single unfilled requirement
  if (items.length === 0) return { total: 1, filled: 0 };

  // Recursively sum up the stats for all nested items using reduce
  return items.reduce(
    (acc, item) => {
      const stats = getCompletionStats(item);
      return {
        total: acc.total + stats.total,
        filled: acc.filled + stats.filled,
      };
    },
    { total: 0, filled: 0 }, // Initial accumulator
  );
};

/**
 * Main function: Handles validation and calculates the final percentage.
 */
function calculateContentCompletion(contents) {
  if (!contents || typeof contents !== "object" || Array.isArray(contents)) {
    return 0;
  }

  // Get the raw numbers
  const { total, filled } = getCompletionStats(contents);

  // Calculate percentage safely
  return total === 0 ? 0 : Math.round((filled / total) * 100);
}

module.exports = { calculateContentCompletion };
