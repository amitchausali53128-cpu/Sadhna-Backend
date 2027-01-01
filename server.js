require('dotenv').config();
const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
const PORT = process.env.PORT || 4000;
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');
// const reportRoutes = require('./routes/reportRoutes');
const userRoutes = require('./controllers/userController');

const app = express();
app.use(cors());
app.use(bodyParser.json());


mongoose.connect(process.env.MONGO_URI, { family: 4 })
.then(() => {
  console.log('MongoDB connected');
  if (process.env.TELEGRAM_POLLING === "true") {
    startTelegramPolling();
  }
})
.catch(err => console.error('MongoDB connection error:', err));

// const authRoutes = require("./routes/authRoutes");
const sadhanaRoutes = require("./routes/sadhanaRoutes");
const reportRoutes = require("./routes/reportRoutes");
const relationRoutes = require("./controllers/relationController");
const telegramRoutes = require("./routes/telegramRoutes");
const chatRoutes = require("./routes/chatRoutes");
const {
  startTelegramPolling,
  ensureTelegramWebhook,
} = require("./controllers/telegramController");

// app.use("/api/auth", authRoutes);

app.use("/api/sadhana", sadhanaRoutes);

app.use("/api/reports", reportRoutes);

app.use('/api/user', userRoutes); // Use the user routes for report-related endpoints

app.use("/api/relations", relationRoutes);

app.use("/api/telegram", telegramRoutes);

app.use("/api/chat", chatRoutes);

app.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    db: mongoose.connection.readyState === 1 ? 'connected' : 'connecting',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

app.get('/node-version', (req, res) => {
  res.json({
    nodeVersion: process.version,          // e.g., "v20.11.0"
    allVersions: process.versions          // Gives versions of V8, OpenSSL, etc.
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  if (process.env.TELEGRAM_POLLING !== "true") {
    ensureTelegramWebhook();
  }
});
