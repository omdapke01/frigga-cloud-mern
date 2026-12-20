import { check } from "./projects.js";

export async function gemini(prompt) {
  const { GEMINI_API_KEY, GEMINI_MODEL = "gemini-2.5-flash" } = process.env;
  check(GEMINI_API_KEY, "Configure GEMINI_API_KEY in backend/.env and restart to use AI chat.", 503);
  let response;
  try {
    response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(GEMINI_MODEL) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    check(false, "Could not reach Gemini. Retry later.", 502);
  }
  check(response.ok, "Gemini request failed. Check the model, key and quota.", 502);
  const data = await response.json();
  const answer = data.candidates?.[0]?.content?.parts?.map(part => part.text).join("").trim();
  check(answer, "Gemini returned no text. Try another request.", 502);
  return answer;
}
