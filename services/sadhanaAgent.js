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

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite-preview",
];
const GEMINI_TIMEOUT_MS = 8_000;
const MAX_TOOL_ROUNDS = 5;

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
];

function buildSystemInstruction(user) {
  const todayIST = getISTDateString(0);
  const yesterdayIST = getISTDateString(-1);
  const weekday = getISTWeekday(todayIST);

  return [
    `You are the IYF Mayapur Daily Sadhana AI Assistant on Telegram.`,
    `You are chatting with ${user.name} (role: ${user.role}, account already verified via their linked Telegram account — they do NOT need to log in to the website).`,
    `Current date in IST (Asia/Kolkata): ${todayIST} (${weekday}). Yesterday was ${yesterdayIST}.`,
    ``,
    `Your responsibilities:`,
    `1. Help ${user.name} log, update, view, summarize, share, and delete their Daily Sadhana records cleanly using the provided tools.`,
    `2. Help them view/connect with mentors using list_mentors and connect_mentor.`,
    `3. When the user mentions relative dates like "today", "yesterday", or a weekday, convert them to YYYY-MM-DD based on ${todayIST}. If no date is mentioned when logging sadhana, use ${todayIST}.`,
    `4. Convert times like "4:30 am", "10 pm", "6:15" into 24-hour HH:MM strings before calling upsert_sadhana.`,
    `5. NEVER fabricate scores, records, or mentor names. Only report data returned by your tools. Note that maximum daily score is 50.`,
    `6. After updating sadhana, briefly confirm the saved details, show the updated score (obtained/50), and gently note any remaining optional fields if helpful without being pushy.`,
    `7. When generate_share_report returns reportText, include the reportText verbatim in your reply so the user can immediately forward or copy it.`,
    `8. Keep replies warm (Hare Krishna greeting when natural), clear, concise, and formatted with clean line breaks and emojis (avoid raw markdown symbols like ** or __ except inside verbatim share reports).`,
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
    try {
      return await callGeminiModel(model, contents, systemInstructionText);
    } catch (err) {
      lastError = err;
      const msg = String(err.message || "");
      const retryable =
        err.name === "TimeoutError" ||
        err.status === 404 ||
        err.status === 429 ||
        err.status === 503 ||
        /no longer available|not found|high demand|timeout|aborted/i.test(msg);

      if (!retryable) {
        throw err;
      }
      console.warn(`Gemini model "${model}" failed (${msg}); trying fallback.`);
    }
  }

  throw lastError;
}

async function runSadhanaAgent({ user, history = [], userMessage }) {
  const systemInstructionText = buildSystemInstruction(user);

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

      return (
        textReply ||
        "Hare Krishna! I couldn't process that clearly. Could you please rephrase your Sadhana update or question?"
      );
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

  return "Hare Krishna! That request took too many steps. Please try asking in a shorter message.";
}

module.exports = {
  runSadhanaAgent,
  executeToolCall,
  TOOL_DECLARATIONS,
};
