import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import "dotenv/config";
import { chromium } from "playwright";
import { findAnswer, loadAnswers } from "./answers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const profileDir = path.join(rootDir, "browser-profile");
const logDir = path.join(rootDir, "logs");
const execFileAsync = promisify(execFile);

const config = {
  checkinUrl: process.env.CHECKIN_URL || "https://www.1point3acres.com/bbs/",
  dailyCheckinUrl: process.env.DAILY_CHECKIN_URL || "https://www.1point3acres.com/next/daily-checkin",
  dailyQuestionUrl: process.env.DAILY_QUESTION_URL || "https://www.1point3acres.com/next/daily-question",
  headless: (process.env.HEADLESS || "true").toLowerCase() !== "false",
  browserChannel: process.env.BROWSER_CHANNEL || "",
  initialLoginPauseMs: Number(process.env.INITIAL_LOGIN_PAUSE_MS || 0),
  checkinMessage: process.env.CHECKIN_MESSAGE || "加油加油加油",
  manualVerificationWaitMs: Number(process.env.MANUAL_VERIFICATION_WAIT_MS || 900000),
  manualVerificationPollMs: Number(process.env.MANUAL_VERIFICATION_POLL_MS || 5000),
  checkinButtonSelector: process.env.CHECKIN_BUTTON_SELECTOR || "",
  questionSelector: process.env.QUESTION_SELECTOR || "",
  answerInputSelector: process.env.ANSWER_INPUT_SELECTOR || "",
  submitButtonSelector: process.env.SUBMIT_BUTTON_SELECTOR || ""
};

function ensureLogDir() {
  fs.mkdirSync(logDir, { recursive: true });
}

function log(message) {
  ensureLogDir();
  const line = `[${new Date().toISOString()}] ${message}`;
  fs.appendFileSync(path.join(logDir, "checkin.log"), `${line}\n`);
  console.log(line);
}

async function clickIfConfigured(page, selector, description) {
  if (!selector) {
    log(`Skipped ${description}: selector is not configured yet.`);
    return false;
  }

  const target = page.locator(selector).first();
  await target.waitFor({ state: "visible", timeout: 10000 });
  await target.click();
  log(`Clicked ${description}.`);
  return true;
}

async function pauseForManualLoginIfNeeded(reason) {
  if (config.headless || config.initialLoginPauseMs <= 0) {
    return;
  }

  log(`${reason} Keeping browser open for ${config.initialLoginPauseMs}ms so you can inspect it manually.`);
  await new Promise((resolve) => setTimeout(resolve, config.initialLoginPauseMs));
}

async function notifyUser(title, message) {
  log(`${title}: ${message}`);

  if (process.platform !== "darwin") {
    return;
  }

  const safeTitle = title.replace(/"/g, '\\"');
  const safeMessage = message.replace(/"/g, '\\"');
  try {
    await execFileAsync("osascript", [
      "-e",
      `display notification "${safeMessage}" with title "${safeTitle}" sound name "Glass"`
    ]);
  } catch (error) {
    log(`Could not show macOS notification: ${error.message}`);
  }
}

async function isDailyCheckinComplete(page, { navigate = false } = {}) {
  if (navigate) {
    await page.goto(config.dailyCheckinUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
  }

  const bodyText = await getBodyText(page);
  return bodyText.includes("今日已签到");
}

function stripOptionPrefix(answer) {
  return answer.replace(/^[A-Z]\.\s*/i, "").trim();
}

async function getBodyText(page) {
  return page.locator("body").innerText({ timeout: 10000 });
}

async function performDailyCheckin(page) {
  await page.goto(config.dailyCheckinUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  log(`Opened daily check-in page: ${page.url()}.`);

  const bodyText = await getBodyText(page);
  if (bodyText.includes("今日已签到")) {
    log("Daily check-in is already completed today.");
    return;
  }

  const messageInput = page.locator('textarea[name="todaysay"]').first();
  if ((await messageInput.count()) > 0) {
    await messageInput.fill(config.checkinMessage);
    log(`Filled check-in message: ${config.checkinMessage}`);
  }

  if (config.checkinButtonSelector) {
    await clickIfConfigured(page, config.checkinButtonSelector, "check-in button");
  } else {
    await page.getByRole("button", { name: "提交签到" }).click();
    log("Clicked daily check-in button.");
  }

  await page.waitForTimeout(5000);
  if (!(await isDailyCheckinComplete(page))) {
    await notifyUser(
      "一亩三分地签到需要验证",
      "页面已经打开并填好内容，请在 Chrome 里完成验证。"
    );

    const deadline = Date.now() + config.manualVerificationWaitMs;
    while (Date.now() < deadline) {
      await page.waitForTimeout(config.manualVerificationPollMs);
      if (await isDailyCheckinComplete(page)) {
        log("Daily check-in completed after manual verification.");
        return;
      }
    }

    throw new Error("Daily check-in was not confirmed before the manual verification timeout.");
  }

  log("Daily check-in completed and confirmed.");
}

function extractQuestion(bodyText) {
  const lines = bodyText
    .split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const questionLine = lines.find((line) => line.startsWith("【题目】"));
  return questionLine ? questionLine.replace(/^【题目】/, "").trim() : "";
}

async function clickAnswer(page, answer) {
  const candidates = [...new Set([answer, stripOptionPrefix(answer)].filter(Boolean))];

  for (const candidate of candidates) {
    const exactText = page.getByText(candidate, { exact: true }).first();
    if ((await exactText.count()) > 0) {
      await exactText.click();
      log(`Selected answer: ${candidate}`);
      return;
    }
  }

  throw new Error(`Could not find answer option on page: ${answer}`);
}

async function submitAnswer(page) {
  const submitButton = page.getByRole("button", { name: /提交|确认|答题/ }).first();
  if ((await submitButton.count()) === 0) {
    throw new Error("Could not find submit button for daily question.");
  }

  await submitButton.click();
  log("Submitted daily question answer.");
}

async function performDailyQuestion(page, answers) {
  await page.goto(config.dailyQuestionUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  log(`Opened daily question page: ${page.url()}.`);

  const bodyText = await getBodyText(page);
  if (bodyText.includes("今日已答题")) {
    log("Daily question is already completed today.");
    return;
  }

  const questionText = config.questionSelector
    ? (await page.locator(config.questionSelector).first().innerText()).trim()
    : extractQuestion(bodyText);

  if (!questionText) {
    await pauseForManualLoginIfNeeded("Could not find the daily question.");
    throw new Error("Could not find the daily question text.");
  }

  log(`Detected question: ${questionText}`);

  const match = findAnswer(questionText, answers);
  if (!match) {
    await notifyUser(
      "一亩三分地答题缺少答案",
      `题库里没有这道题，请手动处理：${questionText}`
    );
    await pauseForManualLoginIfNeeded("No matching answer was found in the answer bank.");
    throw new Error(`No matching answer found in answer bank for question: ${questionText}`);
  }

  if (config.answerInputSelector && config.submitButtonSelector) {
    await page.locator(config.answerInputSelector).first().fill(match.answer);
    log(`Filled answer: ${match.answer}`);
    await page.locator(config.submitButtonSelector).first().click();
    log("Submitted answer.");
    return;
  }

  await clickAnswer(page, match.answer);
  await submitAnswer(page);
  await page.waitForTimeout(2000);
}

async function main() {
  const { answers, answersPath } = loadAnswers(rootDir);
  log(`Loaded ${answers.length} known answers from ${answersPath}.`);

  const browserContext = await chromium.launchPersistentContext(profileDir, {
    headless: config.headless,
    channel: config.browserChannel || undefined,
    viewport: { width: 1280, height: 900 }
  });

  try {
    const page = browserContext.pages()[0] || (await browserContext.newPage());
    await performDailyCheckin(page);
    await performDailyQuestion(page, answers);
  } finally {
    await browserContext.close();
  }
}

main().catch((error) => {
  log(`Failed: ${error.stack || error.message}`);
  process.exitCode = 1;
});
