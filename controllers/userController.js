const router = require("express").Router();

const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");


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

    // JWT payload
    const payload = {
      userId: user._id,
      role: user.role,
    };

    // Create token
    const token = jwt.sign(
      payload,
      process.env.JWT_SECRET,
      {
        expiresIn: "1h",
      }
    );

    // NEVER send password to frontend
    const safeUser = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    res.status(200).json({
      message: "Login successful",
      user: safeUser,
      token,
    });

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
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

module.exports = router;
