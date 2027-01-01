const User = require("../models/User");
const PortalChatSession = require("../models/PortalChatSession");
const { runSadhanaAgentWithMeta } = require("../services/sadhanaAgent");

const MAX_PORTAL_HISTORY = 30;
const MAX_USER_MESSAGE_CHARS = 2000;

function formatMessages(messages = []) {
  return messages.map((msg) => ({
    role: msg.role,
    text: msg.text,
    references: Array.isArray(msg.references)
      ? msg.references.map((r) => ({ title: r.title, url: r.url }))
      : [],
    mutatedDates: Array.isArray(msg.mutatedDates) ? msg.mutatedDates : [],
    timestamp: msg.timestamp,
  }));
}

async function getSadhuHistory(req, res) {
  try {
    const session = await PortalChatSession.findOne({ userId: req.user.userId });
    return res.status(200).json({
      assistantName: "Sadhu",
      messages: formatMessages(session?.messages || []),
    });
  } catch (error) {
    console.error("Get Sadhu chat history error:", error);
    return res.status(500).json({
      message: "Unable to load your conversation with Sadhu right now.",
    });
  }
}

async function sendSadhuMessage(req, res) {
  try {
    const rawMessage = req.body?.message;
    const userMessage = typeof rawMessage === "string" ? rawMessage.trim() : "";
    const selectedDate =
      typeof req.body?.selectedDate === "string" ? req.body.selectedDate.trim() : null;

    if (!userMessage) {
      return res.status(400).json({
        message: "Please enter a message for Sadhu.",
      });
    }

    if (userMessage.length > MAX_USER_MESSAGE_CHARS) {
      return res.status(400).json({
        message: `Please keep your message within ${MAX_USER_MESSAGE_CHARS} characters.`,
      });
    }

    const user = await User.findById(req.user.userId).select("name role email");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    let session = await PortalChatSession.findOne({ userId: user._id });
    if (!session) {
      session = new PortalChatSession({
        userId: user._id,
        messages: [],
      });
    }

    const agentResult = await runSadhanaAgentWithMeta({
      user,
      history: session.messages,
      userMessage,
      channel: "portal",
      selectedDate,
    });

    const now = new Date();
    session.lastInteractionAt = now;
    session.messages.push(
      {
        role: "user",
        text: userMessage,
        references: [],
        mutatedDates: [],
        timestamp: now,
      },
      {
        role: "model",
        text: agentResult.reply,
        references: agentResult.references || [],
        mutatedDates: agentResult.mutatedDates || [],
        timestamp: new Date(),
      }
    );

    if (session.messages.length > MAX_PORTAL_HISTORY) {
      session.messages = session.messages.slice(-MAX_PORTAL_HISTORY);
    }

    await session.save();

    return res.status(200).json({
      assistantName: "Sadhu",
      reply: agentResult.reply,
      didMutateSadhana: Boolean(agentResult.didMutateSadhana),
      mutatedDates: agentResult.mutatedDates || [],
      references: agentResult.references || [],
      messages: formatMessages(session.messages),
    });
  } catch (error) {
    console.error("Sadhu portal chat error:", error);
    return res.status(500).json({
      message:
        "Hare Krishna! Sadhu is experiencing a temporary difficulty right now. Please try again in a moment.",
    });
  }
}

async function clearSadhuHistory(req, res) {
  try {
    await PortalChatSession.deleteOne({ userId: req.user.userId });
    return res.status(200).json({
      assistantName: "Sadhu",
      messages: [],
      message: "Conversation with Sadhu cleared.",
    });
  } catch (error) {
    console.error("Clear Sadhu chat history error:", error);
    return res.status(500).json({
      message: "Unable to clear your conversation right now.",
    });
  }
}

module.exports = {
  getSadhuHistory,
  sendSadhuMessage,
  clearSadhuHistory,
};
