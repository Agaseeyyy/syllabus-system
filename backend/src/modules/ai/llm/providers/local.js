const BASE_URL = process.env.LOCAL_LLM_URL || "http://localhost:8080/v1";
const MODEL = process.env.LOCAL_LLM_MODEL || "gemma-4-e2b";

const http = require("http");
const url = require("url");

async function chatCompletion({
  messages,
  tools,
  responseFormat,
  temperature = 0.7,
  maxTokens = 16384,
  thinking = false,
}) {
  const body = {
    model: MODEL,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  if (tools) body.tools = tools;
  if (responseFormat) body.response_format = responseFormat;
  body.chat_template_kwargs = { enable_thinking: thinking };

  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(body);
    const parsedUrl = url.parse(`${BASE_URL}/chat/completions`);
    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.path,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(postData),
      },
      timeout: 1200000, // 20 minutes timeout
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`Local LLM failed with status code ${res.statusCode}: ${data}`));
        } else {
          try {
            const parsed = JSON.parse(data);
            const choice = parsed.choices?.[0];
            resolve({
              text: choice?.message?.content || "",
              toolCalls: choice?.message?.tool_calls || null,
              reasoning: choice?.message?.reasoning || null,
              usage: parsed.usage,
            });
          } catch (e) {
            reject(e);
          }
        }
      });
    });

    req.on("error", (e) => {
      reject(e);
    });

    req.on("timeout", () => {
      req.destroy(new Error("Local LLM request timed out after 20 minutes"));
    });

    req.write(postData);
    req.end();
  });
}

async function isAvailable() {
  try {
    const res = await fetch(`${BASE_URL}/models`);
    return res.ok;
  } catch {
    return false;
  }
}

module.exports = { createLocalProvider: () => ({ chatCompletion, isAvailable, name: "local" }) };
