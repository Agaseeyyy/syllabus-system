const RESPONSE_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  properties: {
    variables: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          label: { type: "string" },
          sectionTitle: { type: "string" },
          locked: { type: "boolean" },
          binding: { type: "string" },
          confidence: { type: "number" },
          source: {
            type: "object",
            properties: {
              blockId: { type: "string" },
              rowIndex: { type: "number" },
              cellIndex: { type: "number" },
              clusterIndex: { type: "number" },
              clusterEndIndex: { type: "number" },
            },
            required: ["blockId"],
          },
          reason: { type: "string" },
        },
        required: ["name", "locked", "source", "reason"],
      },
    },
    loops: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          label: { type: "string" },
          source: {
            type: "object",
            properties: {
              tableBlockId: { type: "string" },
              templateRowIndex: { type: "number" },
              startBlockId: { type: "string" },
              endBlockId: { type: "string" },
              loopOver: {
                type: "string",
                enum: ["row", "column", "paragraph", "content", "list"],
              },
            },
          },
          section: { type: "string" },
          startRow: { type: "number" },
          endRow: { type: "number" },
          minRows: { type: "number" },
          maxRows: { type: "number" },
          fields: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                label: { type: "string" },
                cellIndex: { type: "number" },
                locked: { type: "boolean" },
                binding: { type: "string" },
              },
              required: ["name"],
            },
          },
          reason: { type: "string" },
        },
        required: ["name", "source", "fields", "reason"],
      },
    },
    lockedFields: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          value: { type: "string" },
        },
        required: ["name", "value"],
      },
    },
  },
  required: ["variables", "loops", "lockedFields"],
};

module.exports = {
  RESPONSE_SCHEMA,
};
