const test = require("node:test");
const assert = require("node:assert/strict");

const {
  searchVanipedia,
  __clearVanipediaCacheForTests,
} = require("../services/vanipediaService");
const {
  runSadhanaAgent,
  runSadhanaAgentWithMeta,
} = require("../services/sadhanaAgent");
const {
  getSadhuHistory,
  sendSadhuMessage,
  clearSadhuHistory,
} = require("../controllers/chatController");

const User = require("../models/User");
const DailySadhana = require("../models/DailySadhana");
const PortalChatSession = require("../models/PortalChatSession");

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("searchVanipedia filters non-English pages and returns real article extracts and URLs", async () => {
  __clearVanipediaCacheForTests();
  const origFetch = global.fetch;

  global.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.searchParams.get("list") === "search") {
      return {
        ok: true,
        json: async () => ({
          query: {
            search: [
              { ns: 0, pageid: 11, title: "ES/Japa", snippet: "Spanish japa" },
              { ns: 0, pageid: 12, title: "SB 1.3.01 - study resources", snippet: "Stub" },
              {
                ns: 0,
                pageid: 155586,
                title: "Chanting Japa - The Foundation of Kṛṣṇa Consciousness",
                snippet: "Regular japa purifies the heart.",
              },
            ],
          },
        }),
      };
    }

    if (u.searchParams.get("pageids") === "155586") {
      return {
        ok: true,
        json: async () => ({
          query: {
            pages: {
              155586: {
                pageid: 155586,
                title: "Chanting Japa - The Foundation of Kṛṣṇa Consciousness",
                fullurl:
                  "https://vanipedia.org/wiki/Chanting_Japa_-_The_Foundation_of_K%E1%B9%9B%E1%B9%A3%E1%B9%87a_Consciousness",
                extract:
                  "Śrīla Prabhupāda emphasizes that regular and strict japa purifies the heart.",
              },
            },
          },
        }),
      };
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const res = await searchVanipedia("japa", 3);
    assert.equal(res.source, "vanipedia");
    assert.equal(res.results.length, 1);
    assert.equal(
      res.results[0].title,
      "Chanting Japa - The Foundation of Kṛṣṇa Consciousness"
    );
    assert.match(res.results[0].url, /^https:\/\/vanipedia\.org\/wiki\//);
    assert.match(res.results[0].extract, /purifies the heart/);
  } finally {
    global.fetch = origFetch;
  }
});

test("searchVanipedia falls back to verified articles if network fails", async () => {
  __clearVanipediaCacheForTests();
  const origFetch = global.fetch;
  global.fetch = async () => {
    throw new Error("Network down");
  };

  try {
    const res = await searchVanipedia("japa", 2);
    assert.equal(res.source, "fallback");
    assert.equal(res.results.length, 2);
    assert.ok(res.results[0].url.startsWith("https://vanipedia.org/wiki/"));
  } finally {
    global.fetch = origFetch;
  }
});

test("runSadhanaAgentWithMeta grounds Sadhu in Vanipedia references and tracks sadhana mutations", async () => {
  __clearVanipediaCacheForTests();
  process.env.GEMINI_API_KEY = "fake-gemini-key";

  const origFindOneSadhana = DailySadhana.findOne;
  const origSaveSadhana = DailySadhana.prototype.save;
  const origFetch = global.fetch;

  DailySadhana.findOne = async () => null;
  DailySadhana.prototype.save = async function () {
    return this;
  };

  let capturedSystemInstruction = "";
  let geminiCall = 0;

  global.fetch = async (url, options) => {
    const urlStr = String(url);
    if (urlStr.includes("generativelanguage.googleapis.com")) {
      geminiCall += 1;
      const body = JSON.parse(options.body);
      capturedSystemInstruction = body.systemInstruction?.parts?.[0]?.text || "";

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
                          date: "2026-12-28",
                          wakeUpTime: "04:30",
                          chantingRounds: 16,
                        },
                      },
                    },
                    {
                      functionCall: {
                        name: "search_vanipedia",
                        args: { query: "japa" },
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
                    text: "Hare Krishna, dear Arjuna! Kindly allow me to confirm your 16 rounds and 04:30 wake-up. As highlighted on Vanipedia (Chanting Japa - The Foundation of Kṛṣṇa Consciousness), regular japa purifies the heart.",
                  },
                ],
              },
            },
          ],
        }),
      };
    }

    if (urlStr.includes("vanipedia.org/w/api.php")) {
      const u = new URL(urlStr);
      if (u.searchParams.get("list") === "search") {
        return {
          ok: true,
          json: async () => ({
            query: {
              search: [
                {
                  ns: 0,
                  pageid: 155586,
                  title: "Chanting Japa - The Foundation of Kṛṣṇa Consciousness",
                  snippet: "Regular japa purifies the heart.",
                },
              ],
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          query: {
            pages: {
              155586: {
                pageid: 155586,
                title: "Chanting Japa - The Foundation of Kṛṣṇa Consciousness",
                fullurl:
                  "https://vanipedia.org/wiki/Chanting_Japa_-_The_Foundation_of_K%E1%B9%9B%E1%B9%A3%E1%B9%87a_Consciousness",
                extract: "Regular japa purifies the heart.",
              },
            },
          },
        }),
      };
    }

    throw new Error(`Unexpected URL: ${urlStr}`);
  };

  try {
    const mockUser = { _id: "507f1f77bcf86cd799439011", name: "Arjuna", role: "student" };
    const result = await runSadhanaAgentWithMeta({
      user: mockUser,
      history: [],
      userMessage: "Woke up at 4:30 am and chanted 16 rounds today",
      channel: "portal",
    });

    assert.match(capturedSystemInstruction, /You are Sadhu/i);
    assert.match(capturedSystemInstruction, /Vanipedia/i);
    assert.match(capturedSystemInstruction, /polite/i);
    assert.equal(result.didMutateSadhana, true);
    assert.deepEqual(result.mutatedDates, ["2026-12-28"]);
    assert.equal(result.references.length, 1);
    assert.equal(
      result.references[0].title,
      "Chanting Japa - The Foundation of Kṛṣṇa Consciousness"
    );
    assert.match(result.reply, /Hare Krishna, dear Arjuna/i);

    const stringOnlyReply = await runSadhanaAgent({
      user: mockUser,
      history: [],
      userMessage: "Hare Krishna",
      channel: "telegram",
    });
    assert.equal(typeof stringOnlyReply, "string");
  } finally {
    DailySadhana.findOne = origFindOneSadhana;
    DailySadhana.prototype.save = origSaveSadhana;
    global.fetch = origFetch;
    delete process.env.GEMINI_API_KEY;
  }
});

test("chatController validates input, persists Sadhu session, and clears history", async () => {
  process.env.GEMINI_API_KEY = "fake-gemini-key";

  const origFindById = User.findById;
  const origFindOneSession = PortalChatSession.findOne;
  const origDeleteOneSession = PortalChatSession.deleteOne;
  const origFetch = global.fetch;

  const storedSession = {
    userId: "u1",
    messages: [],
    lastInteractionAt: null,
    save: async function () {
      return this;
    },
  };

  User.findById = () => ({
    select: async () => ({ _id: "u1", name: "Govinda", role: "student" }),
  });
  PortalChatSession.findOne = async () => storedSession;
  let cleared = false;
  PortalChatSession.deleteOne = async () => {
    cleared = true;
    storedSession.messages = [];
  };
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: "Hare Krishna, dear Govinda! How may I humbly assist you?" }],
          },
        },
      ],
    }),
  });

  try {
    const emptyRes = createMockRes();
    await sendSadhuMessage({ user: { userId: "u1" }, body: { message: "   " } }, emptyRes);
    assert.equal(emptyRes.statusCode, 400);

    const sendRes = createMockRes();
    await sendSadhuMessage(
      {
        user: { userId: "u1" },
        body: { message: "Hare Krishna Sadhu", selectedDate: "2026-12-27" },
      },
      sendRes
    );
    assert.equal(sendRes.statusCode, 200);
    assert.equal(sendRes.body.assistantName, "Sadhu");
    assert.equal(sendRes.body.messages.length, 2);
    assert.ok(Array.isArray(sendRes.body.messages[1].mutatedDates));

    const historyRes = createMockRes();
    await getSadhuHistory({ user: { userId: "u1" } }, historyRes);
    assert.equal(historyRes.statusCode, 200);
    assert.equal(historyRes.body.assistantName, "Sadhu");
    assert.equal(historyRes.body.messages.length, 2);

    const clearRes = createMockRes();
    await clearSadhuHistory({ user: { userId: "u1" } }, clearRes);
    assert.equal(clearRes.statusCode, 200);
    assert.equal(cleared, true);
  } finally {
    User.findById = origFindById;
    PortalChatSession.findOne = origFindOneSession;
    PortalChatSession.deleteOne = origDeleteOneSession;
    global.fetch = origFetch;
    delete process.env.GEMINI_API_KEY;
  }
});
