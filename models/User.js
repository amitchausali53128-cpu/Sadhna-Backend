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
      required: true,
    },

    role: {
      type: String,
      enum: ["student", "admin", "superadmin"],
      default: "student",
    },

    // Only used when role = student
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    
    onboarding : {
      type: onboardingSchema,
      default: null,
    },

    phone: {
      type: String,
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
  },


  {
    timestamps: true,
  }
);

module.exports = mongoose.model("User", userSchema);