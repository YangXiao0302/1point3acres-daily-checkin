import fs from "node:fs";
import path from "node:path";

function normalizeText(value) {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+/g, "")
    .trim();
}

function parseSimpleAnswerFile(content) {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const tabIndex = line.indexOf("\t");
      if (tabIndex !== -1) {
        return {
          question: line.slice(0, tabIndex).trim(),
          answer: line.slice(tabIndex + 1).trim()
        };
      }

      const equalsIndex = line.indexOf("=");
      if (equalsIndex !== -1) {
        return {
          question: line.slice(0, equalsIndex).trim(),
          answer: line.slice(equalsIndex + 1).trim()
        };
      }

      return null;
    })
    .filter(Boolean);
}

function parseQuestionBank(content) {
  return content
    .split("【题目】")
    .slice(1)
    .map((block) => {
      const lines = block
        .split(/[\r\n\u2028\u2029]+/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        return null;
      }

      const question = lines[0];
      const checkedLine = lines.find((line) => /^\s*✓/.test(line));
      const fallbackAnswer = lines.length === 2 ? lines[1] : "";
      const answer = checkedLine ? checkedLine.replace(/^\s*✓\s*/, "").trim() : fallbackAnswer;

      if (!question || !answer) {
        return null;
      }

      return { question, answer };
    })
    .filter(Boolean);
}

export function resolveAnswersPath(rootDir) {
  if (process.env.ANSWERS_FILE) {
    return path.resolve(rootDir, process.env.ANSWERS_FILE);
  }

  const candidates = [
    path.join(rootDir, "data", "answers.txt"),
    path.join(rootDir, "每日答题题库.txt")
  ];

  const nonPlaceholder = candidates.find((candidate) => {
    if (!fs.existsSync(candidate)) {
      return false;
    }

    const content = fs.readFileSync(candidate, "utf8");
    return content.includes("【题目】") || parseSimpleAnswerFile(content).length > 0;
  });

  return nonPlaceholder || candidates[0];
}

export function loadAnswers(rootDir) {
  const answersPath = resolveAnswersPath(rootDir);

  if (!fs.existsSync(answersPath)) {
    return { answers: [], answersPath };
  }

  const content = fs.readFileSync(answersPath, "utf8");
  const answers = content.includes("【题目】")
    ? parseQuestionBank(content)
    : parseSimpleAnswerFile(content);

  return { answers, answersPath };
}

export function findAnswer(questionText, answers) {
  const normalizedQuestion = normalizeText(questionText);

  return answers.find(({ question }) => {
    const normalizedKnownQuestion = normalizeText(question);
    return (
      normalizedQuestion.includes(normalizedKnownQuestion) ||
      normalizedKnownQuestion.includes(normalizedQuestion)
    );
  });
}
