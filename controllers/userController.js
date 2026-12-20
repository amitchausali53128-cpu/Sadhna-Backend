const crypto = require("node:crypto");
const router = require("express").Router();

const User = require("../models/User");
const { TelegramSession } = require("../models/TelegramSession");
const authMiddleware = require("../middleware/authMiddleware");
const {
  normalizeTelegramUsername,
  formatTelegramUsername,
} = require("../utils/telegramUtils");
const googleAuthService = require("../services/googleAuthService");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

function buildSafeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar || null,
    telegramLinked: Boolean(user.telegramChatId || user.telegramUsername),
  };
}

function issueAuthResponse(user, res, message = "Login successful") {
  const payload = {
    userId: user._id,
    role: user.role,
  };

  const token = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

  return res.status(200).json({
    message,
    user: buildSafeUser(user),
    token,
  });
}


// =====================================================
// REGISTER
// =====================================================

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, onboarding, phone, address, dob } = req.body;

    // Basic validation
    if (!name || !email || !password) {
      return res.status(400).json({
        message: "name, email and password are required",
      });
    }

    // Check whether user already exists
    const existingUser = await User.findOne({
      email: email.toLowerCase(),
    });

    if (existingUser) {
      return res.status(400).json({
        message: "User already exists",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    // Do NOT take role/adminId from req.body here.
    // Normal registration creates a student.
    const newUser = new User({
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      role: "student",
      adminId: null,
      onboarding,
      phone,
      address,
      dob
    });

    

    await newUser.save();

    res.status(200).json({
      message: "User registered successfully",
    });

  } catch (error) {
    console.error("Register error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
});

router.post("/register/admin", async (req, res)=>{

const {name, email, password, adminSecret} = req.body;

try{

  if(!name || !email || !password || !adminSecret){
    return res.status(400).json({
      message: "name, email, password and adminSecret are required"
    });
  }

  if(adminSecret !== process.env.ADMIN_SECRET){
    return res.status(403).json({
      message: "Invalid admin secret"
    });
  }

  const existingUser = await User.findOne({
    email: email.toLowerCase()
  });

  if(existingUser){
    return res.status(400).json({
      message: "User already exists"
    });
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const newAdmin = new User({
    name,
    email: email.toLowerCase(),
    password: hashedPassword,
    role: "admin",
    adminId: null
  });

  await newAdmin.save();

  res.status(200).json({
    message: "Admin registered successfully"
  });

}
catch(e){
  console.err(e);
}

} );

// =====================================================
// LOGIN
// =====================================================

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    // Find user
    const user = await User.findOne({
      email: email.toLowerCase(),
    });

    if (!user) {
      return res.status(400).json({
        message: "Invalid credentials",
      });
    }

    if (!user.password) {
      return res.status(400).json({
        message: "This account uses Google Sign-In. Please continue with Google.",
      });
    }

    // Compare password
    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(400).json({
        message: "Invalid credentials",
      });
    }

    return issueAuthResponse(user, res, "Login successful");

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
});

// =====================================================
// GOOGLE SIGN-IN
// =====================================================

router.get("/google/config", (_req, res) => {
  res.status(200).json({
    clientId: process.env.GOOGLE_CLIENT_ID || null,
  });
});

router.post("/google", async (req, res) => {
  try {
    const { credential } = req.body || {};

    if (!credential) {
      return res.status(400).json({
        message: "Google credential token is required",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        message: "Google Sign-In is not configured on the server",
      });
    }

    let profile;
    try {
      profile = await googleAuthService.verifyGoogleIdToken(credential);
    } catch (verifyErr) {
      console.error("Google token verification error:", verifyErr.message);
      return res.status(401).json({
        message: "Invalid or expired Google sign-in token",
      });
    }

    let user = await User.findOne({ googleId: profile.googleId });
    if (!user) {
      user = await User.findOne({ email: profile.email });
      if (user) {
        user.googleId = profile.googleId;
        if (!user.avatar && profile.avatar) {
          user.avatar = profile.avatar;
        }
        await user.save();
      } else {
        user = new User({
          name: profile.name,
          email: profile.email,
          password: null,
          googleId: profile.googleId,
          authProvider: "google",
          avatar: profile.avatar,
          role: "student",
        });
        await user.save();
      }
    } else if (profile.avatar && user.avatar !== profile.avatar) {
      user.avatar = profile.avatar;
      await user.save();
    }

    return issueAuthResponse(user, res, "Google sign-in successful");
  } catch (error) {
    console.error("Google sign-in error:", error);
    return res.status(500).json({
      message: "Server error",
    });
  }
});


// =====================================================
// GET ALL USERS
// =====================================================

router.get("/", async (req, res) => {
  try {

    // Exclude password
    const users = await User.find()
      .select("-password");

    res.status(200).json(users);

  } catch (error) {
    console.error("Get users error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
});

/*======================================================
GET all Admins
======================================================*/

router.get("/admins", async (req, res) => {
  try {

    // Exclude password
    const admins = await User.find({ role: "admin" })
      .select("name");

    res.status(200).json(admins);

  } catch (error) {
    console.error("Get admins error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
});

//get my admins
router.get("/myadmins/:userId", async (req, res) => {
  try {
    const { userId } = req.params;

    // Find the user by ID
    const user = await User.findById(userId).populate("admins", "name email");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Return the list of admins associated with the user
    res.status(200).json(user.admins);

  } catch (error) {
    console.error("Get my admins error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// =====================================================
// TELEGRAM LINKING (Authenticated User Only)
// =====================================================

function getTelegramBotUsername() {
  return normalizeTelegramUsername(process.env.TELEGRAM_BOT_USERNAME) || null;
}

function buildTelegramDeepLink(botUsername, token) {
  if (!botUsername || !token) return null;
  return `https://t.me/${botUsername}?start=${encodeURIComponent(token)}`;
}

router.get("/telegram", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(
      "telegramChatId telegramUsername telegramLinkToken telegramLinkTokenExpiresAt"
    );
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const botUsername = getTelegramBotUsername();
    const hasActiveToken =
      user.telegramLinkToken &&
      user.telegramLinkTokenExpiresAt &&
      user.telegramLinkTokenExpiresAt > new Date();

    res.status(200).json({
      linked: Boolean(user.telegramChatId || user.telegramUsername),
      chatConnected: Boolean(user.telegramChatId),
      telegramUsername: user.telegramUsername || null,
      displayUsername: formatTelegramUsername(user.telegramUsername) || null,
      botUsername,
      linkToken: hasActiveToken ? user.telegramLinkToken : null,
      linkTokenExpiresAt: hasActiveToken ? user.telegramLinkTokenExpiresAt : null,
      deepLink: hasActiveToken
        ? buildTelegramDeepLink(botUsername, user.telegramLinkToken)
        : null,
    });
  } catch (error) {
    console.error("Get Telegram link error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

router.put("/telegram", authMiddleware, async (req, res) => {
  try {
    const { telegramUsername } = req.body;
    const normalized = normalizeTelegramUsername(telegramUsername);

    if (!normalized) {
      return res.status(400).json({
        message:
          "Please enter a valid Telegram username (5-32 characters using letters, numbers, or underscores, e.g. @your_name).",
      });
    }

    const existingOwner = await User.findOne({
      telegramUsername: normalized,
      _id: { $ne: req.user.userId },
    });

    if (existingOwner) {
      return res.status(409).json({
        message:
          "This Telegram username is already linked to another Sadhna account.",
      });
    }

    const currentUser = await User.findById(req.user.userId);
    if (!currentUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const usernameChanged = currentUser.telegramUsername !== normalized;
    currentUser.telegramUsername = normalized;
    if (usernameChanged) {
      currentUser.telegramChatId = null;
      await TelegramSession.deleteOne({ userId: req.user.userId });
    }
    await currentUser.save();

    res.status(200).json({
      message:
        "Telegram username linked successfully. You can now message the bot on Telegram!",
      linked: true,
      chatConnected: Boolean(currentUser.telegramChatId),
      telegramUsername: currentUser.telegramUsername,
      displayUsername: formatTelegramUsername(currentUser.telegramUsername),
      botUsername: getTelegramBotUsername(),
    });
  } catch (error) {
    console.error("Link Telegram username error:", error);
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "This Telegram username is already linked to another Sadhna account.",
      });
    }
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/telegram/link-token", authMiddleware, async (req, res) => {
  try {
    const linkToken = crypto.randomBytes(8).toString("hex");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      {
        telegramLinkToken: linkToken,
        telegramLinkTokenExpiresAt: expiresAt,
      },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const botUsername = getTelegramBotUsername();

    res.status(200).json({
      linkToken,
      expiresAt,
      botUsername,
      deepLink: buildTelegramDeepLink(botUsername, linkToken),
    });
  } catch (error) {
    console.error("Generate Telegram link token error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

router.delete("/telegram", authMiddleware, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      {
        telegramChatId: null,
        telegramUsername: null,
        telegramLinkToken: null,
        telegramLinkTokenExpiresAt: null,
      },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await TelegramSession.deleteOne({ userId: req.user.userId });

    res.status(200).json({
      message: "Telegram account unlinked successfully.",
      linked: false,
      telegramUsername: null,
    });
  } catch (error) {
    console.error("Unlink Telegram error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
