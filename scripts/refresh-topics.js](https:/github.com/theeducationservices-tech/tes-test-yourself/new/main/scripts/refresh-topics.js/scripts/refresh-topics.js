import fs from "fs";
import path from "path";

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error("Missing GEMINI_API_KEY");
  process.exit(1);
}

const manifestPath = path.join("data", "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const target = manifest.tests.find((t) => t.status === "active");
if (!target) process.exit(0);

const prompt = `
Generate 2 MCQs, 1 short question (4 marks), and 1 long question (16 marks) for:
Board: ${target.board}, Level: ${target.level}, Subject: ${target.subject} (${target.subjectCode}), Topic: ${target.topic}, Syllabus: ${target.syllabusVersion}.
Return ONLY valid JSON matching:
{
  "id": "${target.id}",
  "subjectCode": "${target.subjectCode}",
  "topic": "${target.topic}",
  "syllabusVersion": "${target.syllabusVersion}",
  "questions": [
    {
      "id": "q1",
      "type": "mcq",
      "ao": "AO1",
      "marks": 1,
      "prompt": "...",
      "options": ["A", "B", "C", "D"],
      "correctIndex": 0,
      "explanation": "..."
    }
  ]
}`;

async function run() {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });

  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Invalid question array");
  }

  const outPath = path.join(target.path);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2));

  manifest.updatedAt = new Date().toISOString();
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log("Updated:", outPath);
}

run().catch((err) => {
  console.error("Gatekeeper kept previous shard:", err.message);
  process.exit(1);
});
