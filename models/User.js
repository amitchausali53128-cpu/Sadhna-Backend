const mongoose = require("mongoose");

const onboardingSchema = new mongoose.Schema(
  {
    contribution:{
      type: String,
      required: true,
    },

    expectation:{
      type: String,
      required: true,
    },

    inspiration:{
      type: [String]
    }
  }
)


const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: false,
      default: null,
    },

    googleId: {
      type: String,
      default: null,
      trim: true,
    },

    authProvider: {
      type: String,
      enum: ["local", "google"],
      default: "local",
    },

    avatar: {
      type: String,
      default: null,
    },

    role: {
      type: String,
      enum: ["student", "admin", "superadmin"],
      default: "student",
    },
    
    onboarding : {
      type: onboardingSchema,
      default: null,
    },

    phone: {
      type: String,
      default: null,
    },

    telegramChatId: {
      type: String,
      default: null,
      trim: true,
    },

    telegramUsername: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },

    telegramLinkToken: {
      type: String,
      default: null,
    },

    telegramLinkTokenExpiresAt: {
      type: Date,
      default: null,
    },

    address: {
      type: String,
      default: null,
    },

    dob: {
      type: Date,
      default: null,
    },

    admins: [{
      type: mongoose.Schema.Types.ObjectId,
   
    }],
  },


  {
    timestamps: true,
  }
);

userSchema.index(
  { googleId: 1 },
  {
    unique: true,
    partialFilterExpression: { googleId: { $type: "string" } },
  }
);

userSchema.index(
  { telegramChatId: 1 },
  {
    unique: true,
    partialFilterExpression: { telegramChatId: { $type: "string" } },
  }
);

userSchema.index(
  { telegramUsername: 1 },
  {
    unique: true,
    partialFilterExpression: { telegramUsername: { $type: "string" } },
  }
);

userSchema.index(
  { telegramLinkToken: 1 },
  {
    unique: true,
    partialFilterExpression: { telegramLinkToken: { $type: "string" } },
  }
);

module.exports = mongoose.model("User", userSchema);