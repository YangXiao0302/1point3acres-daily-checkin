import { execFile } from "node:child_process";
import process from "node:process";
import { promisify } from "node:util";

import "dotenv/config";

const execFileAsync = promisify(execFile);
const checkinUrl = process.env.DAILY_CHECKIN_URL || "https://www.1point3acres.com/next/daily-checkin";
const questionUrl = process.env.DAILY_QUESTION_URL || "https://www.1point3acres.com/next/daily-question";

async function notify(title, message) {
  if (process.platform !== "darwin") {
    console.log(`${title}: ${message}`);
    return;
  }

  await execFileAsync("osascript", [
    "-e",
    `display notification "${message.replace(/"/g, '\\"')}" with title "${title.replace(/"/g, '\\"')}" sound name "Glass"`
  ]);
}

async function openInChrome(url) {
  if (process.platform === "darwin") {
    await execFileAsync("open", ["-a", "Google Chrome", url]);
    return;
  }

  console.log(`Open this URL: ${url}`);
}

await notify("一亩三分地签到提醒", "请在正常 Chrome 窗口完成签到和每日答题。");
await openInChrome(checkinUrl);
await openInChrome(questionUrl);

console.log(`Opened check-in: ${checkinUrl}`);
console.log(`Opened question: ${questionUrl}`);
