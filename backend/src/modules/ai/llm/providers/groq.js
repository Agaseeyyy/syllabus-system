const BASE_URL = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";
const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

async function chatCompletion({
  messages,
  tools,
  responseFormat,
  temperature = 0.2,
  maxTokens = 4096,
}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY environment variable is missing");
  }

  const body = {
    model: MODEL,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  if (tools) body.tools = tools;
  if (responseFormat) {
    if (responseFormat.type === "json_schema") {
      body.response_format = { type: "json_object" };
    } else {
      body.response_format = responseFormat;
    }
  }

  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Groq API failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const choice = data.choices?.[0];

  return {
    text: choice?.message?.content || "",
    toolCalls: choice?.message?.tool_calls || null,
    reasoning: null,
    usage: data.usage || null,
  };
}

async function isAvailable() {
  return Boolean(process.env.GROQ_API_KEY);
}

module.exports = {
  createGroqProvider: () => ({ chatCompletion, isAvailable, name: "groq" }),
};
