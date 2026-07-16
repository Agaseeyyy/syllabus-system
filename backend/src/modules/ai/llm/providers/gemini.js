const { GoogleGenAI, ThinkingLevel } = require("@google/genai");

let genaiInstance = null;
function getGenAI() {
  if (!genaiInstance) {
    genaiInstance = new GoogleGenAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY || "dummy",
    });
  }
  return genaiInstance;
}

async function chatCompletion({
  messages,
  tools,
  responseFormat,
  temperature = 0.2,
  maxTokens = 4096,
  thinking = false,
}) {
  const systemMessage = messages.find((m) => m.role === "system");
  const userMessages = messages.filter((m) => m.role !== "system");

  const contents = userMessages.map((m) => ({
    role: m.role === "assistant" ? "model" : m.role,
    parts: [{ text: m.content }],
  }));

  const config = {
    systemInstruction: systemMessage?.content,
    temperature,
    maxOutputTokens: maxTokens,
  };

  if (thinking) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
  }

  if (tools) {
    config.tools = [{ functionDeclarations: tools }];
  }

  if (responseFormat?.type === "json_schema") {
    config.responseMimeType = "application/json";
    config.responseSchema = responseFormat.json_schema?.schema;
  }

  const result = await getGenAI().models.generateContent({
    model: "gemma-4-31b-it",
    contents,
    config,
  });

  const toolCalls = extractToolCalls(result);

  return {
    text: result.text,
    toolCalls: toolCalls.length > 0 ? toolCalls : null,
    reasoning: null,
    usage: null,
  };
}

function extractToolCalls(result) {
  const parts =
    result?.candidates?.[0]?.content?.parts ??
    result?.response?.candidates?.[0]?.content?.parts ??
    [];

  const calls = [];
  for (const part of parts) {
    if (part?.functionCall) {
      calls.push({
        id: `call_${Date.now()}`,
        type: "function",
        function: {
          name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args ?? {}),
        },
      });
    }
  }
  return calls;
}

async function isAvailable() {
  return !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}

module.exports = {
  createGeminiProvider: () => ({ chatCompletion, isAvailable, name: "gemini" }),
};
