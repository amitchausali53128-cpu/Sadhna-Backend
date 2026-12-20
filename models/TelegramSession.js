const mongoose = require("mongoose");

const chatMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "model"],
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const telegramSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    telegramChatId: {
      type: String,
      required: true,
      index: true,
    },
    messages: {
      type: [chatMessageSchema],
      default: [],
    },
    lastInteractionAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

const processedTelegramUpdateSchema = new mongoose.Schema({
  updateId: {
    type: String,
    required: true,
    unique: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 86400, // 24h TTL
  },
});

const TelegramSession = mongoose.model("TelegramSession", telegramSessionSchema);
const ProcessedTelegramUpdate = mongoose.model(
  "ProcessedTelegramUpdate",
  processedTelegramUpdateSchema
);

module.exports = {
  TelegramSession,
  ProcessedTelegramUpdate,
};
