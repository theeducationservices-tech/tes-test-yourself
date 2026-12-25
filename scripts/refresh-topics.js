const fs = require("fs");
const path = require("path");

function normalizeShard(parsed, item) {
  const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
  const normalizedQuestions = questions.map((q, idx) => {
    const type = q.type || (Array.isArray(q.options) && q.options.length ? "mcq" : "short");
    const options = Array.isArray(q.options) ? q.options : [];
    let correctIndex = Number.isInteger(q.correctIndex) ? q.correctIndex : -1;

    if (type === "mcq" && correctIndex < 0 && typeof q.answer === "string") {
      const found = options.findIndex(
        (opt) => opt.trim().toLowerCase() === q.answer.trim().toLowerCase()
      );
      if (found >= 0) correctIndex = found;
      else if (/^[A-D]$/i.test(q.answer.trim())) {
        correctIndex = q.answer.trim().toUpperCase().charCodeAt(0) - 65;
      }
    }

    const marks = Number(q.marks) || (type === "mcq" ? 1 : type === "long" ? 16 : 4);
    const out = {
      id: q.id || `${item.id}-q${idx + 1}`,
      type,
      topic: q.topic || item.topic,
      ao: q.ao || (type === "mcq" ? "AO1" : type === "long" ? "AO1/AO2/AO3/AO4" : "AO1/AO2"),
      marks,
      prompt: q.prompt || q.question || "",
      explanation: q.explanation || "",
      modelAnswer: q.modelAnswer || q.explanation || "",
      resource: {
        title: q.resource?.title || `${item.topic} Notes`,
        desc: q.resource?.desc || `Free TES revision guide for ${item.subjectCode}.`,
        url: q.resource?.url || "source-material.html"
      }
    };

    if (type === "mcq") {
      out.options = options;
      out.correctIndex = correctIndex >= 0 ? correctIndex : 0;
    } else if (type === "short") {
      out.keywords = Array.isArray(q.keywords) && q.keywords.length
        ? q.keywords
        : [{ words: ["explain", "impact", "business"], marks, label: "Key AO1/AO2 points" }];
    } else {
      out.rubric = Array.isArray(q.rubric) && q.rubric.length
        ? q.rubric
        : [
            { ao: "AO1", words: ["definition", "concept"], marks: 3 },
            { ao: "AO2", words: ["application", "context"], marks: 3 },
            { ao: "AO3", words: ["analysis", "because", "therefore"], marks: 5 },
            { ao: "AO4", words: ["evaluation", "however", "conclusion"], marks: 5 }
          ];
    }

    return out;
  });

  if (normalizedQuestions.length === 0) {
    throw new Error(`No valid questions generated for ${item.id}`);
  }

  const totalMarks = normalizedQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  return {
    id: item.id,
    board: item.board,
    level: item.level,
    subjectCode: item.subjectCode,
    subject: item.subject,
    topic: item.topic,
    syllabusVersion: item.syllabusVersion || "2026-2028",
    status: item.status || "active",
    totalMarks,
    thresholds: parsed.thresholds || { a: 0.72, b: 0.62, c: 0.52, d: 0.42, e: 0.32 },
    questions: normalizedQuestions
  };
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

  const manifestPath = path.resolve("data/manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  for (const item of manifest.tests || []) {
    if (item.status !== "active") continue;

    const prompt = `Generate a JSON exam practice shard for ${item.board} ${item.level} ${item.subject} (${item.subjectCode}), topic: ${item.topic}, syllabus: ${item.syllabusVersion || "2026-2028"}.
Include 2 MCQs, 1 short structured question (4 marks), and 1 long evaluation question (16 marks).
Return ONLY valid JSON matching:
{
  "id": "${item.id}",
  "board": "${item.board}",
  "level": "${item.level}",
  "subjectCode": "${item.subjectCode}",
  "subject": "${item.subject}",
  "topic": "${item.topic}",
  "syllabusVersion": "${item.syllabusVersion || "2026-2028"}",
  "status": "active",
  "totalMarks": 22,
  "thresholds": { "a": 0.72, "b": 0.62, "c": 0.52, "d": 0.42, "e": 0.32 },
  "questions": [
    {
      "id": "q1",
      "type": "mcq",
      "ao": "AO1",
      "marks": 1,
      "prompt": "...",
      "options": ["...", "...", "...", "..."],
      "correctIndex": 0,
      "explanation": "...",
      "modelAnswer": "...",
      "resource": { "title": "...", "desc": "...", "url": "source-material.html" }
    }
  ]
}`;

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
    const parsed = JSON.parse(raw);
    const shard = normalizeShard(parsed, item);

    const outPath = path.resolve(item.path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(shard, null, 2) + "\n");
  }

  manifest.updatedAt = new Date().toISOString();
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}

main().catch((err) => {
  console.error(err.stack || err);
  process.exit(1);
});
