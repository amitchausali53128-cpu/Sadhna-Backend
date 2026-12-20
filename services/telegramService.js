const crypto = require("node:crypto");

const TELEGRAM_API_BASE = "https://api.telegram.org";
const MAX_TELEGRAM_TEXT_LENGTH = 4000;

function verifyWebhookSecret(receivedSecret) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expectedSecret) {
    return true;
  }
  if (!receivedSecret) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  const receivedBuf = Buffer.from(String(receivedSecret), "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function splitMessageChunks(text, maxLength = MAX_TELEGRAM_TEXT_LENGTH) {
  const normalized = String(text || "").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLength) return [normalized];

  const chunks = [];
  let remaining = normalized;

  while (remaining.length > maxLength) {
    let splitIdx = remaining.lastIndexOf("\n", maxLength);
    if (splitIdx < Math.floor(maxLength * 0.4)) {
      splitIdx = remaining.lastIndexOf(" ", maxLength);
    }
    if (splitIdx <= 0) {
      splitIdx = maxLength;
    }

    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

async function callTelegramApi(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN must be configured.");
  }

  const response = await fetch(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload || {}),
    signal: AbortSignal.timeout(35_000),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    const description =
      data?.description || `Telegram API error (${response.status})`;
    throw new Error(description);
  }

  return data.result;
}

async function sendTelegramText(chatId, text) {
  const chunks = splitMessageChunks(text);
  const results = [];

  for (const chunk of chunks) {
    const result = await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
    });
    results.push(result);
  }

  return results;
}

async function sendChatAction(chatId, action = "typing") {
  try {
    await callTelegramApi("sendChatAction", {
      chat_id: chatId,
      action,
    });
  } catch (err) {
    console.warn("Telegram sendChatAction failed:", err.message);
  }
}

async function getTelegramUpdates(offset, timeoutSeconds = 25) {
  return callTelegramApi("getUpdates", {
    offset,
    timeout: timeoutSeconds,
    allowed_updates: ["message"],
  });
}

module.exports = {
  verifyWebhookSecret,
  splitMessageChunks,
  sendTelegramText,
  sendChatAction,
  getTelegramUpdates,
  callTelegramApi,
};
