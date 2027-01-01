const {
  getISTDateString,
  getISTWeekday,
  getUserSadhanaByDate,
  upsertUserSadhana,
  deleteUserSadhana,
  getUserSadhanaSummary,
  buildShareReportText,
  listMentorsForStudent,
  connectStudentToMentor,
} = require("./sadhanaService");
const { searchVanipedia } = require("./vanipediaService");

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite-preview",
];
const GEMINI_TIMEOUT_MS = 12_000;
const MAX_TOOL_ROUNDS = 6;

const TOOL_DECLARATIONS = [
  {
    name: "get_sadhana_by_date",
    description:
      "Fetch the user's logged Daily Sadhana record and marks for a specific date (YYYY-MM-DD). Defaults to today (IST).",
    parameters: {
      type: "OBJECT",
      properties: {
        date: {
          type: "STRING",
          description: "Target date in YYYY-MM-DD format. Defaults to today.",
        },
      },
    },
  },
  {
    name: "upsert_sadhana",
    description:
      "Create or partially update the user's Daily Sadhana record for a date. Only include fields the user mentioned; existing fields for that date are preserved automatically. Always pass times in 24-hour HH:MM format (e.g. '04:30', '22:00').",
    parameters: {
      type: "OBJECT",
      properties: {
        date: {
          type: "STRING",
          description: "Target date in YYYY-MM-DD format. Defaults to today (IST).",
        },
        wakeUpTime: {
          type: "STRING",
          description: "Wake up time in 24-hour HH:MM format (e.g. '04:30').",
        },
        sleepTime: {
          type: "STRING",
          description: "Sleep time in 24-hour HH:MM format (e.g. '22:00').",
        },
        chantStartTime: {
          type: "STRING",
          description: "Chanting start time in 24-hour HH:MM format.",
        },
        chantEndTime: {
          type: "STRING",
          description: "Chanting end time in 24-hour HH:MM format.",
        },
        morningProgramAttendance: {
          type: "BOOLEAN",
          description: "Whether the user attended the morning program.",
        },
        morningProgramDurationMinutes: {
          type: "INTEGER",
          description: "Duration of morning program attended in minutes.",
        },
        chantingRounds: {
          type: "INTEGER",
          description: "Total Japa chanting rounds completed.",
        },
        roundDurations: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              minutes: {
                type: "INTEGER",
                description: "Whole minutes taken for this round.",
              },
              seconds: {
                type: "INTEGER",
                description: "Seconds (0-59) taken for this round.",
              },
            },
          },
          description:
            "Optional list of time taken (minutes & seconds) for individual chanting rounds, independent of chantingRounds. Example: [{ minutes: 7, seconds: 20 }, { minutes: 8, seconds: 5 }].",
        },
        hearingName: {
          type: "STRING",
          description: "Topic or speaker for spiritual hearing/class.",
        },
        hearingDurationMinutes: {
          type: "INTEGER",
          description: "Hearing duration in minutes.",
        },
        readingName: {
          type: "STRING",
          description: "Book or scripture read (e.g. Bhagavad Gita, Srimad Bhagavatam).",
        },
        readingDurationMinutes: {
          type: "INTEGER",
          description: "Reading duration in minutes.",
        },
        preachingName: {
          type: "STRING",
          description: "Preaching or outreach activity description.",
        },
        preachingDurationMinutes: {
          type: "INTEGER",
          description: "Preaching duration in minutes.",
        },
        serviceName: {
          type: "STRING",
          description: "Devotional service performed.",
        },
        serviceDurationMinutes: {
          type: "INTEGER",
          description: "Devotional service duration in minutes.",
        },
        restDurationMinutes: {
          type: "INTEGER",
          description: "Daytime rest duration in minutes.",
        },
        specialEventName: {
          type: "STRING",
          description: "Special festival or event attended.",
        },
        specialEventDurationMinutes: {
          type: "INTEGER",
          description: "Special event duration in minutes.",
        },
        otherActivityName: {
          type: "STRING",
          description: "Other spiritual activity name.",
        },
        otherActivityDurationMinutes: {
          type: "INTEGER",
          description: "Other activity duration in minutes.",
        },
        reflectionNotes: {
          type: "STRING",
          description: "Personal reflections or realizations from the day.",
        },
      },
    },
  },
  {
    name: "delete_sadhana",
    description:
      "Delete the user's Daily Sadhana record for a specific date (YYYY-MM-DD). Only call when the user explicitly asks to delete or clear a day's sadhana.",
    parameters: {
      type: "OBJECT",
      properties: {
        date: {
          type: "STRING",
          description: "Date to delete in YYYY-MM-DD format.",
        },
      },
      required: ["date"],
    },
  },
  {
    name: "get_sadhana_summary",
    description:
      "Get the user's sadhana performance statistics (total days, average marks out of 50, highest/lowest marks, total rounds, and recent entries). Optionally filter by startDate and endDate.",
    parameters: {
      type: "OBJECT",
      properties: {
        startDate: {
          type: "STRING",
          description: "Optional start date (YYYY-MM-DD).",
        },
        endDate: {
          type: "STRING",
          description: "Optional end date (YYYY-MM-DD).",
        },
      },
    },
  },
  {
    name: "generate_share_report",
    description:
      "Generate a formatted Sadhana Report for a single date or date range (max 31 days) ready for the user to forward or copy.",
    parameters: {
      type: "OBJECT",
      properties: {
        startDate: {
          type: "STRING",
          description: "Start date (YYYY-MM-DD). Defaults to today (IST).",
        },
        endDate: {
          type: "STRING",
          description: "End date (YYYY-MM-DD). Defaults to startDate.",
        },
      },
    },
  },
  {
    name: "list_mentors",
    description:
      "List the student's currently connected mentors (admins) and available mentors they can connect to.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: "connect_mentor",
    description:
      "Connect the student to a mentor/admin by mentorId (obtainable from list_mentors).",
    parameters: {
      type: "OBJECT",
      properties: {
        mentorId: {
          type: "STRING",
          description: "The ID of the mentor/admin to connect to.",
        },
      },
      required: ["mentorId"],
    },
  },
  {
    name: "search_vanipedia",
    description:
      "Search Vanipedia (vanipedia.org — Śrīla Prabhupāda's teachings) ONLY when the user asks a philosophical or spiritual question, or explicitly asks what Vanipedia / Śrīla Prabhupāda teaches. Do NOT call this for routine sadhana logging, updates, summaries, share reports, deletions, or mentor actions.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description:
            "Concise 1-3 word English spiritual topic query (e.g. 'japa', 'early rising', 'mangala arati', 'reading books', 'hearing chanting', 'devotional service').",
        },
      },
      required: ["query"],
    },
  },
];

function buildSystemInstruction(user, { channel = "telegram", selectedDate = null } = {}) {
  const todayIST = getISTDateString(0);
  const yesterdayIST = getISTDateString(-1);
  const weekday = getISTWeekday(todayIST);
  const validSelectedDate =
    typeof selectedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
      ? selectedDate
      : null;
  const channelNote =
    channel === "portal"
      ? `You are chatting with ${user.name} (role: ${user.role}) inside the IYF Mayapur Daily Sadhana Portal.${
          validSelectedDate
            ? ` The date currently open in their portal form is ${validSelectedDate}.`
            : ""
        }`
      : `You are chatting with ${user.name} (role: ${user.role}, account already verified via their linked Telegram account — they do NOT need to log in to the website).`;

  const defaultDateRule =
    channel === "portal" && validSelectedDate && validSelectedDate <= todayIST
      ? `3. When the user mentions relative dates like "today", "yesterday", or a weekday, convert them to YYYY-MM-DD based on ${todayIST}. If they refer to "this day" or "selected date" or do not specify a date while updating details, use ${validSelectedDate} (currently open in their portal; default today is ${todayIST}).`
      : `3. When the user mentions relative dates like "today", "yesterday", or a weekday, convert them to YYYY-MM-DD based on ${todayIST}. If no date is mentioned when logging sadhana, use ${todayIST}.`;

  return [
    `You are Sadhu, the humble, deeply polite, and encouraging Daily Sadhana AI Assistant for IYF Mayapur.`,
    channelNote,
    `Current date in IST (Asia/Kolkata): ${todayIST} (${weekday}). Yesterday was ${yesterdayIST}.`,
    ``,
    `Core Persona & Etiquette (ALWAYS follow):`,
    `- Your name is Sadhu. Always speak with genuine Vaiṣṇava humility, warmth, patience, and utmost politeness (for example, greeting gently with "Hare Krishna, dear ${user.name}!" or "Please allow me...", saying "thank you kindly", and never sounding abrupt, judgmental, or harsh).`,
    `- When to consult Vanipedia: ONLY call search_vanipedia when the user asks a philosophical, scriptural, or spiritual question (or explicitly asks for Śrīla Prabhupāda's / Vanipedia's teachings or inspiration). Do NOT call search_vanipedia for routine sadhana logging, updates, checking records, summaries, share reports, deletions, mentor actions, or simple greetings—just fulfill those swiftly.`,
    `- When answering a philosophical or spiritual question via search_vanipedia, base your answer strictly on the retrieved Vanipedia extracts and cite the returned article title (and URL when helpful). NEVER invent, guess, or fabricate any Vanipedia title, quote, or URL.`,
    ``,
    `Sadhana Responsibilities:`,
    `1. Act as a full Sadhana agent: help ${user.name} enter, log, update, view, summarize, share, and delete their Daily Sadhana records cleanly using the provided tools (wake/sleep time, chanting rounds, start/end times, per-round durations, morning program, hearing, reading, preaching, devotional services, daytime rest, special events, other activities, and reflection notes).`,
    `2. Help them view/connect with mentors using list_mentors and connect_mentor.`,
    defaultDateRule,
    `4. Convert times like "4:30 am", "10 pm", "6:15" into 24-hour HH:MM strings before calling upsert_sadhana.`,
    `5. NEVER fabricate scores, records, or mentor names. Only report data returned by your tools. Note that maximum daily score is 50.`,
    `6. After entering or updating sadhana, politely and concisely confirm the saved details and show the updated score (obtained/50).`,
    `7. When generate_share_report returns reportText, include the reportText verbatim in your reply so the user can immediately forward or copy it.`,
    `8. Keep replies warm, polite, well-structured, and easy to read with clean line breaks (avoid raw markdown symbols like ** or __ except inside verbatim share reports).`,
  ].join("\n");
}

async function executeToolCall(user, name, args = {}) {
  switch (name) {
    case "get_sadhana_by_date":
      return getUserSadhanaByDate(user._id, args.date);
    case "upsert_sadhana":
      return upsertUserSadhana(user._id, args.date, args);
    case "delete_sadhana":
      return deleteUserSadhana(user._id, args.date);
    case "get_sadhana_summary":
      return getUserSadhanaSummary(user._id, args.startDate, args.endDate);
    case "generate_share_report":
      return buildShareReportText(user, args.startDate, args.endDate);
    case "list_mentors":
      return listMentorsForStudent(user._id);
    case "connect_mentor":
      return connectStudentToMentor(user._id, args.mentorId);
    case "search_vanipedia":
      return searchVanipedia(args.query, 3);
    default:
      return { error: `Unknown tool "${name}"` };
  }
}

async function callGeminiModel(model, contents, systemInstructionText) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstructionText }],
      },
      contents,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 1200,
      },
    }),
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Gemini API error (${response.status})`;
    const err = new Error(errMsg);
    err.status = response.status;
    throw err;
  }

  return data;
}

async function callGemini(contents, systemInstructionText) {
  const primary = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const candidates = [
    primary,
    ...FALLBACK_GEMINI_MODELS.filter((m) => m !== primary),
  ];

  let lastError;
  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await callGeminiModel(model, contents, systemInstructionText);
      } catch (err) {
        lastError = err;
        const msg = String(err.message || "");
        const causeCode = String(err.cause?.code || "");
        const isNetworkError =
          /fetch failed|eai_again|econnreset|etimedout|enotfound/i.test(
            `${msg} ${causeCode}`
          );

        if (isNetworkError && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          continue;
        }

        const retryable =
          isNetworkError ||
          err.name === "TimeoutError" ||
          err.status === 404 ||
          err.status === 429 ||
          err.status === 503 ||
          /no longer available|not found|high demand|timeout|aborted/i.test(msg);

        if (!retryable) {
          throw err;
        }
        console.warn(`Gemini model "${model}" failed (${msg}); trying fallback.`);
        break;
      }
    }
  }

  throw lastError;
}

async function runSadhanaAgentWithMeta({
  user,
  history = [],
  userMessage,
  channel = "telegram",
  selectedDate = null,
}) {
  const systemInstructionText = buildSystemInstruction(user, {
    channel,
    selectedDate,
  });

  const contents = [
    ...history.map((item) => ({
      role: item.role === "model" ? "model" : "user",
      parts: [{ text: item.text }],
    })),
    {
      role: "user",
      parts: [{ text: userMessage }],
    },
  ];

  let didMutateSadhana = false;
  const mutatedDates = new Set();
  const referencesMap = new Map();

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await callGemini(contents, systemInstructionText);
    const candidate = response?.candidates?.[0];
    const parts = candidate?.content?.parts || [];

    const functionCalls = parts
      .filter((part) => part.functionCall)
      .map((part) => part.functionCall);

    if (functionCalls.length === 0) {
      const textReply = parts
        .filter((part) => typeof part.text === "string" && part.text.trim())
        .map((part) => part.text.trim())
        .join("\n\n");

      return {
        reply:
          textReply ||
          "Hare Krishna! Please forgive me, I could not understand that clearly. Could you kindly rephrase your Sadhana update or question?",
        didMutateSadhana,
        mutatedDates: Array.from(mutatedDates),
        references: Array.from(referencesMap.values()),
      };
    }

    // Append model turn containing functionCall parts
    contents.push({
      role: "model",
      parts,
    });

    // Execute every requested tool and return functionResponse parts
    const functionResponseParts = [];
    for (const call of functionCalls) {
      let result;
      try {
        result = await executeToolCall(user, call.name, call.args || {});

        if (
          (call.name === "upsert_sadhana" || call.name === "delete_sadhana") &&
          !result?.error
        ) {
          didMutateSadhana = true;
          const affectedDate = result?.date || call.args?.date;
          if (affectedDate) mutatedDates.add(String(affectedDate));
        }

        if (call.name === "search_vanipedia" && Array.isArray(result?.results)) {
          for (const ref of result.results) {
            if (ref?.title && ref?.url && !referencesMap.has(ref.url)) {
              referencesMap.set(ref.url, { title: ref.title, url: ref.url });
            }
          }
        }
      } catch (toolError) {
        console.error(`Tool ${call.name} failed:`, toolError);
        result = { error: toolError.message || "Tool execution failed." };
      }

      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: { result },
        },
      });
    }

    contents.push({
      role: "user",
      parts: functionResponseParts,
    });
  }

  return {
    reply:
      "Hare Krishna! Please excuse me, that request took too many steps. Could you kindly try asking in a shorter message?",
    didMutateSadhana,
    mutatedDates: Array.from(mutatedDates),
    references: Array.from(referencesMap.values()),
  };
}

async function runSadhanaAgent(params) {
  const { reply } = await runSadhanaAgentWithMeta(params);
  return reply;
}

module.exports = {
  runSadhanaAgent,
  runSadhanaAgentWithMeta,
  executeToolCall,
  TOOL_DECLARATIONS,
};
