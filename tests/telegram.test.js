const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeTelegramUsername,
  formatTelegramUsername,
} = require("../utils/telegramUtils");
const {
  normalizeTimeHHMM,
  isValidDateString,
  getISTDateString,
} = require("../services/sadhanaService");
const {
  verifyWebhookSecret,
  splitMessageChunks,
} = require("../services/telegramService");
const {
  processTelegramUpdate,
  ensureTelegramWebhook,
} = require("../controllers/telegramController");
const { runSadhanaAgent } = require("../services/sadhanaAgent");

const User = require("../models/User");
const DailySadhana = require("../models/DailySadhana");
const {
  TelegramSession,
  ProcessedTelegramUpdate,
} = require("../models/TelegramSession");

test("telegramUtils normalizes valid and rejects invalid usernames", () => {
  assert.equal(normalizeTelegramUsername("@Arjuna_108"), "arjuna_108");
  assert.equal(normalizeTelegramUsername("  Radhika_Das "), "radhika_das");
  assert.equal(normalizeTelegramUsername("abc"), null);
  assert.equal(normalizeTelegramUsername("bad-name!"), null);
  assert.equal(normalizeTelegramUsername(""), null);
  assert.equal(formatTelegramUsername("arjuna_108"), "@arjuna_108");
});

test("sadhanaService normalizes 12h/24h time strings and validates dates", () => {
  assert.equal(normalizeTimeHHMM("4:30 am"), "04:30");
  assert.equal(normalizeTimeHHMM("12:15 AM"), "00:15");
  assert.equal(normalizeTimeHHMM("12:15 PM"), "12:15");
  assert.equal(normalizeTimeHHMM("10:05 pm"), "22:05");
  assert.equal(normalizeTimeHHMM("21:45"), "21:45");
  assert.equal(normalizeTimeHHMM("25:00"), undefined);

  assert.equal(isValidDateString("2026-11-27"), true);
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.match(getISTDateString(0), /^\d{4}-\d{2}-\d{2}$/);
});

test("telegramService verifies webhook secret token and splits long messages", () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = "tg-secret-123";
  assert.equal(verifyWebhookSecret("tg-secret-123"), true);
  assert.equal(verifyWebhookSecret("wrong-secret"), false);
  assert.equal(verifyWebhookSecret(undefined), false);

  const longText = Array.from(
    { length: 100 },
    (_, i) => `Line ${i}: Hare Krishna`
  ).join("\n");
  const chunks = splitMessageChunks(longText, 200);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 200));

  delete process.env.TELEGRAM_WEBHOOK_SECRET;
});

test("processTelegramUpdate NEVER texts unlinked Telegram users", async () => {
  const origCreate = ProcessedTelegramUpdate.create;
  const origFindOneUser = User.findOne;
  const origFetch = global.fetch;

  let fetchCalled = false;
  ProcessedTelegramUpdate.create = async () => ({ updateId: "1001" });
  User.findOne = async () => null;
  global.fetch = async () => {
    fetchCalled = true;
    throw new Error("Should not call fetch for unlinked Telegram user");
  };

  try {
    await processTelegramUpdate({
      update_id: 1001,
      message: {
        message_id: 1,
        from: { id: 777777, is_bot: false, username: "stranger_user" },
        chat: { id: 777777, type: "private" },
        text: "Hare Krishna",
      },
    });
    assert.equal(fetchCalled, false);
  } finally {
    ProcessedTelegramUpdate.create = origCreate;
    User.findOne = origFindOneUser;
    global.fetch = origFetch;
  }
});

test("processTelegramUpdate binds via /start <token> deep link and welcomes user", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "fake-tg-token";

  const origCreate = ProcessedTelegramUpdate.create;
  const origFindOneUser = User.findOne;
  const origFetch = global.fetch;

  const sentMessages = [];
  let userSaved = false;

  const mockUser = {
    _id: "507f1f77bcf86cd799439011",
    name: "Arjuna",
    role: "student",
    telegramChatId: null,
    telegramUsername: null,
    telegramLinkToken: "abc123token",
    telegramLinkTokenExpiresAt: new Date(Date.now() + 60000),
    save: async () => {
      userSaved = true;
    },
  };

  ProcessedTelegramUpdate.create = async () => ({ updateId: "1002" });
  User.findOne = async (query) => {
    if (query.telegramLinkToken === "abc123token") return mockUser;
    return null;
  };

  global.fetch = async (url, options) => {
    assert.match(String(url), /api\.telegram\.org\/botfake-tg-token\/sendMessage/);
    sentMessages.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 10 } }),
    };
  };

  try {
    await processTelegramUpdate({
      update_id: 1002,
      message: {
        message_id: 2,
        from: { id: 555111, is_bot: false, username: "Arjuna_Dev" },
        chat: { id: 555111, type: "private" },
        text: "/start abc123token",
      },
    });

    assert.equal(userSaved, true);
    assert.equal(mockUser.telegramChatId, "555111");
    assert.equal(mockUser.telegramUsername, "arjuna_dev");
    assert.equal(mockUser.telegramLinkToken, null);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].chat_id, "555111");
    assert.match(sentMessages[0].text, /Hare Krishna Arjuna/);
  } finally {
    ProcessedTelegramUpdate.create = origCreate;
    User.findOne = origFindOneUser;
    global.fetch = origFetch;
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});

test("processTelegramUpdate resolves by linked @username, runs Gemini agent, and replies", async () => {
  process.env.GEMINI_API_KEY = "fake-gemini-key";
  process.env.TELEGRAM_BOT_TOKEN = "fake-tg-token";

  const origCreate = ProcessedTelegramUpdate.create;
  const origFindOneUser = User.findOne;
  const origFindOneSession = TelegramSession.findOne;
  const origFindOneSadhana = DailySadhana.findOne;
  const origSaveSadhana = DailySadhana.prototype.save;
  const origFetch = global.fetch;

  const sentMessages = [];
  let sessionSaved = false;
  let userSaved = false;

  const mockUser = {
    _id: "507f1f77bcf86cd799439022",
    name: "Radhika",
    role: "student",
    telegramChatId: null,
    telegramUsername: "radhika_108",
    save: async () => {
      userSaved = true;
    },
  };

  ProcessedTelegramUpdate.create = async () => ({ updateId: "1003" });
  User.findOne = async (query) => {
    if (query.telegramUsername === "radhika_108") return mockUser;
    return null;
  };
  TelegramSession.findOne = async () => ({
    userId: mockUser._id,
    telegramChatId: "888222",
    messages: [],
    save: async () => {
      sessionSaved = true;
    },
  });
  DailySadhana.findOne = async () => null;
  DailySadhana.prototype.save = async function () {
    return this;
  };

  let geminiCall = 0;
  global.fetch = async (url, options) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      geminiCall += 1;
      if (geminiCall === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: "upsert_sadhana",
                        args: {
                          date: "2026-11-27",
                          wakeUpTime: "04:30",
                          chantingRounds: 16,
                        },
                      },
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: "Hare Krishna Radhika! Saved 16 rounds and 04:30 wake-up.",
                  },
                ],
              },
            },
          ],
        }),
      };
    }

    if (String(url).includes("api.telegram.org")) {
      if (String(url).endsWith("/sendMessage")) {
        sentMessages.push(JSON.parse(options.body));
      }
      return {
        ok: true,
        json: async () => ({ ok: true, result: { message_id: 20 } }),
      };
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    await processTelegramUpdate({
      update_id: 1003,
      message: {
        message_id: 3,
        from: { id: 888222, is_bot: false, username: "Radhika_108" },
        chat: { id: 888222, type: "private" },
        text: "Woke up at 4:30 am and chanted 16 rounds",
      },
    });

    assert.equal(userSaved, true);
    assert.equal(mockUser.telegramChatId, "888222");
    assert.equal(sessionSaved, true);
    assert.equal(geminiCall, 2);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].chat_id, "888222");
    assert.match(sentMessages[0].text, /Hare Krishna Radhika/);
  } finally {
    ProcessedTelegramUpdate.create = origCreate;
    User.findOne = origFindOneUser;
    TelegramSession.findOne = origFindOneSession;
    DailySadhana.findOne = origFindOneSadhana;
    DailySadhana.prototype.save = origSaveSadhana;
    global.fetch = origFetch;
    delete process.env.GEMINI_API_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});

test("ensureTelegramWebhook registers webhook from RENDER_EXTERNAL_URL when polling is false", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "fake-tg-token";
  process.env.TELEGRAM_WEBHOOK_SECRET = "my-secret";
  process.env.TELEGRAM_POLLING = "false";
  process.env.RENDER_EXTERNAL_URL = "https://sadhna-backend.onrender.com";

  const origFetch = global.fetch;
  const calls = [];

  global.fetch = async (url, options) => {
    const method = String(url).split("/").pop();
    const body = JSON.parse(options.body || "{}");
    calls.push({ method, body });

    if (method === "getWebhookInfo") {
      return { ok: true, json: async () => ({ ok: true, result: { url: "" } }) };
    }
    if (method === "setWebhook") {
      return { ok: true, json: async () => ({ ok: true, result: true }) };
    }
    throw new Error(`Unexpected method: ${method}`);
  };

  try {
    await ensureTelegramWebhook();
    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, "getWebhookInfo");
    assert.equal(calls[1].method, "setWebhook");
    assert.equal(
      calls[1].body.url,
      "https://sadhna-backend.onrender.com/api/telegram/webhook"
    );
    assert.equal(calls[1].body.secret_token, "my-secret");
  } finally {
    global.fetch = origFetch;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.TELEGRAM_POLLING;
    delete process.env.RENDER_EXTERNAL_URL;
  }
});
