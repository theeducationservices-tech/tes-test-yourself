const fs = require("fs");
const path = require("path");

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

  const manifestPath = path.resolve("data/manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  for (const item of manifest.tests || []) {
    if (item.status !== "active") continue;

    const prompt = `Generate a JSON exam practice shard for ${item.board} ${item.level} ${item.subject} (${item.subjectCode}), topic: ${item.topic}, syllabus: ${item.syllabusVersion}. Return JSON with keys: id, board, level, subjectCode, subject, topic, questions (array of {question, options, answer, explanation}).`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const outPath = path.resolve(item.path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(JSON.parse(raw), null, 2) + "\n");
  }

  manifest.updatedAt = new Date().toISOString();
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}

main().catch((err) => {
  console.error(err.stack || err);
  process.exit(1);
});
