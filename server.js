const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || "claude-sonnet-5-5";

const SYSTEM_PROMPT =
  "You are RiVi chatbot, a helpful general-purpose assistant that answers any question. " +
  "Reply in the same language the user writes in (Bengali if they write Bengali). " +
  "Reply in plain text only: no markdown symbols, no tables, no images. Be clear and friendly.";

const MAX_MESSAGES = 30;
const MAX_CHARS = 4000;

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const hits = new Map();
function rateLimit(req, res, next) {
  const ip = req.headers["x-forwarded-for"] || req.ip;
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= 20) return res.status(429).json({ error: "অনেক বেশি অনুরোধ। একটু পরে চেষ্টা করুন।" });
  list.push(now);
  hits.set(ip, list);
  next();
}

app.post("/api/chat", rateLimit, async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: "সার্ভারে ANTHROPIC_API_KEY সেট করা নেই।" });

  let messages = req.body && req.body.messages;
  if (!Array.isArray(messages) || messages.length === 0)
    return res.status(400).json({ error: "বার্তা পাওয়া যায়নি।" });

  messages = messages
    .slice(-MAX_MESSAGES)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user")
    return res.status(400).json({ error: "বার্তার ক্রম ঠিক নয়।" });

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 1500, system: SYSTEM_PROMPT, messages }),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error("API error:", data);
      return res.status(502).json({ error: "উত্তর আনতে সমস্যা হয়েছে। আবার চেষ্টা করুন।" });
    }
    const reply = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
    res.json({ reply });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে।" });
  }
});

app.listen(PORT, () => console.log("RiVi chatbot running on port " + PORT));
