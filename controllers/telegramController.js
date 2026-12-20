const User = require("../models/User");
const {
  TelegramSession,
  ProcessedTelegramUpdate,
} = require("../models/TelegramSession");
const { normalizeTelegramUsername } = require("../utils/telegramUtils");
const {
  verifyWebhookSecret,
  sendTelegramText,
  sendChatAction,
  getTelegramUpdates,
  callTelegramApi,
} = require("../services/telegramService");
const { runSadhanaAgent } = require("../services/sadhanaAgent");

const MAX_SESSION_HISTORY = 20;

function buildWelcomeMessage(userName) {
  return [
    `Hare Krishna ${userName}! 🙏`,
    `Your Telegram is linked to your IYF Mayapur Sadhna account. You can manage everything right here without logging in to the website:`,
    ``,
    `• Log/Update Sadhna: "Woke up at 4:30 am, chanted 16 rounds from 5:00 to 6:30, read Gita 30 mins"`,
    `• Check a Day: "Show my sadhna for today" or "yesterday"`,
    `• Score & Summary: "Show my average score this week"`,
    `• Share Report: "Share my sadhna report for the last 3 days"`,
    `• Mentors: "Show available mentors" or "Connect me to a mentor"`,
  ].join("\n");
}

async function resolveLinkedUser(chatId, username, linkToken) {
  if (linkToken) {
    const tokenUser = await User.findOne({
      telegramLinkToken: linkToken,
      telegramLinkTokenExpiresAt: { $gt: new Date() },
    });

    if (tokenUser) {
      const chatOwner = await User.findOne({
        telegramChatId: chatId,
        _id: { $ne: tokenUser._id },
      });

      if (chatOwner) {
        return {
          conflictMessage:
            "This Telegram account is already linked to another Sadhna account. Please unlink it in the Sadhna portal first.",
        };
      }

      tokenUser.telegramChatId = chatId;
      if (username) {
        tokenUser.telegramUsername = username;
      }
      tokenUser.telegramLinkToken = null;
      tokenUser.telegramLinkTokenExpiresAt = null;
      await tokenUser.save();

      return { user: tokenUser, justLinked: true };
    }
  }

  let user = await User.findOne({ telegramChatId: chatId });
  if (user) {
    if (username && user.telegramUsername !== username) {
      user.telegramUsername = username;
      await user.save().catch(() => {});
    }
    return { user, justLinked: false };
  }

  if (username) {
    user = await User.findOne({ telegramUsername: username });
    if (user) {
      user.telegramChatId = chatId;
      await user.save();
      return { user, justLinked: true };
    }
  }

  return { user: null, justLinked: false };
}

async function processTelegramUpdate(update) {
  if (!update || update.update_id === undefined || !update.message) {
    return;
  }

  const message = update.message;
  if (message.from?.is_bot || message.chat?.type !== "private") {
    return;
  }

  // Deduplicate webhook / polling updates
  try {
    await ProcessedTelegramUpdate.create({ updateId: String(update.update_id) });
  } catch (err) {
    if (err.code === 11000) {
      return;
    }
    throw err;
  }

  const chatId = String(message.chat.id);
  const username = normalizeTelegramUsername(message.from?.username);
  const userText = typeof message.text === "string" ? message.text.trim() : "";

  const startMatch = userText.match(
    /^\/start(?:@\S+)?(?:\s+([a-zA-Z0-9_-]+))?$/i
  );
  const linkToken = startMatch?.[1] || null;

  const { user, justLinked, conflictMessage } = await resolveLinkedUser(
    chatId,
    username,
    linkToken
  );

  if (conflictMessage) {
    await sendTelegramText(chatId, conflictMessage);
    return;
  }

  // STRICT OPT-IN: Only respond to users who linked their Telegram in the Sadhna portal.
  if (!user) {
    console.info(
      `Ignored Telegram message from unlinked chatId=${chatId}${
        username ? ` (@${username})` : ""
      }`
    );
    return;
  }

  if (justLinked && startMatch) {
    await sendTelegramText(chatId, buildWelcomeMessage(user.name));
    return;
  }

  if (!userText) {
    await sendTelegramText(
      chatId,
      "Hare Krishna! Currently I can only read text messages. Please type your Sadhana update or question (for example: 'Chanted 16 rounds, woke up at 4:30 am, read Gita 30 mins')."
    );
    return;
  }

  if (/^\/(start|help)(?:@\S+)?$/i.test(userText)) {
    await sendTelegramText(chatId, buildWelcomeMessage(user.name));
    return;
  }

  await sendChatAction(chatId, "typing");

  let session = await TelegramSession.findOne({ userId: user._id });
  if (!session) {
    session = new TelegramSession({
      userId: user._id,
      telegramChatId: chatId,
      messages: [],
    });
  }

  let reply;
  try {
    reply = await runSadhanaAgent({
      user,
      history: session.messages,
      userMessage: userText,
    });
  } catch (agentErr) {
    console.error("Sadhana AI agent error:", agentErr);
    await sendTelegramText(
      chatId,
      "Hare Krishna! I'm having a temporary issue processing your request. Please try again in a moment."
    );
    return;
  }

  session.telegramChatId = chatId;
  session.lastInteractionAt = new Date();
  session.messages.push(
    { role: "user", text: userText },
    { role: "model", text: reply }
  );
  if (session.messages.length > MAX_SESSION_HISTORY) {
    session.messages = session.messages.slice(-MAX_SESSION_HISTORY);
  }
  await session.save();

  await sendTelegramText(chatId, reply);
}

const handleWebhook = (req, res) => {
  const secretHeader = req.get("x-telegram-bot-api-secret-token");
  if (!verifyWebhookSecret(secretHeader)) {
    return res.sendStatus(403);
  }

  res.status(200).json({ ok: true });

  processTelegramUpdate(req.body).catch((err) => {
    console.error("Telegram webhook processing failed:", err);
  });
};

let pollingActive = false;

async function startTelegramPolling() {
  if (pollingActive) return;
  if (
    process.env.TELEGRAM_POLLING !== "true" ||
    !process.env.TELEGRAM_BOT_TOKEN
  ) {
    return;
  }

  pollingActive = true;
  console.log("Telegram long-polling enabled for local development.");

  try {
    await callTelegramApi("deleteWebhook", { drop_pending_updates: false });
  } catch (err) {
    console.warn("Unable to delete Telegram webhook before polling:", err.message);
  }

  let offset = 0;
  while (pollingActive) {
    try {
      const updates = await getTelegramUpdates(offset, 25);
      for (const update of updates) {
        offset = Math.max(offset, Number(update.update_id) + 1);
        await processTelegramUpdate(update);
      }
    } catch (err) {
      console.error("Telegram polling error:", err.message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

async function ensureTelegramWebhook() {
  if (
    process.env.TELEGRAM_POLLING === "true" ||
    !process.env.TELEGRAM_BOT_TOKEN
  ) {
    return;
  }

  const baseUrl =
    process.env.TELEGRAM_WEBHOOK_URL || process.env.RENDER_EXTERNAL_URL;
  if (!baseUrl) {
    return;
  }

  const trimmed = baseUrl.replace(/\/+$/, "");
  const targetUrl = trimmed.endsWith("/api/telegram/webhook")
    ? trimmed
    : `${trimmed}/api/telegram/webhook`;

  try {
    const info = await callTelegramApi("getWebhookInfo");
    if (info?.url === targetUrl && !info?.last_error_message) {
      return;
    }

    const payload = {
      url: targetUrl,
      allowed_updates: ["message"],
    };
    if (process.env.TELEGRAM_WEBHOOK_SECRET) {
      payload.secret_token = process.env.TELEGRAM_WEBHOOK_SECRET;
    }

    await callTelegramApi("setWebhook", payload);
    console.log(`Telegram webhook registered: ${targetUrl}`);
  } catch (err) {
    console.error("Failed to ensure Telegram webhook:", err.message);
  }
}

module.exports = {
  handleWebhook,
  processTelegramUpdate,
  startTelegramPolling,
  ensureTelegramWebhook,
};
