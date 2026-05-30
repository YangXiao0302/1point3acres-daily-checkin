# 1Point3Acres Daily Check-in Reminder

Local helper for a semi-automated 1Point3Acres daily check-in workflow.

This project is intentionally conservative:

- It uses a persistent local browser profile, so you can log in manually once.
- It does not store your password in code.
- It leaves page selectors configurable because forum pages can change.
- It does not bypass CAPTCHA, two-factor authentication, or anti-automation controls.
- If Cloudflare Turnstile appears, use the reminder workflow and complete verification in your normal browser.

## Files

- `src/checkin.js`: main automation script.
- `src/remind-checkin.js`: reminder-only script that opens normal Chrome for manual completion.
- `src/answers.js`: answer-bank parser and matcher.
- `data/answers.txt`: question-answer file. Replace this with your txt file.
- `每日答题题库.txt`: also supported locally when present, but ignored by git.
- `.env.example`: copy to `.env` and fill in page URL/selectors.
- `logs/checkin.log`: generated after runs.
- `browser-profile/`: generated after runs; stores local browser login state.

## Setup

```bash
npm install
cp .env.example .env
```

Recommended daily reminder flow:

```bash
npm run remind
```

This sends a macOS notification and opens the check-in/question pages in your normal Chrome, so you can complete verification manually.

The older Playwright flow is still available for pages that do not trigger browser verification:

```bash
npm run checkin:headed
```

## Answer File Format

`data/answers.txt` supports either:

```text
question text = answer text
question text<TAB>answer text
```

Blank lines and lines beginning with `#` are ignored.

The script also supports a question bank like:

```text
【题目】问题内容
错误选项
✓ 正确答案
错误选项
```

Set `ANSWERS_FILE=每日答题题库.txt` in `.env` if you want to choose that file explicitly.

## Scheduling

After we confirm the script works manually, we can schedule it for 12:00 PM every day with either:

- macOS `launchd`, which runs locally even when Codex is not open.
- Codex automation, which is easier to manage from this workspace.

I recommend `launchd` for this task because it is a simple daily local job.

## Turnstile Fallback

If Cloudflare Turnstile blocks the automated browser, use the reminder-only workflow:

```bash
npm run remind
```

This sends a macOS notification and opens the check-in/question pages in your normal Chrome, so you can complete the verification manually.
