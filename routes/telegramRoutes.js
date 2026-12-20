const router = require("express").Router();
const { handleWebhook } = require("../controllers/telegramController");

router.post("/webhook", handleWebhook);

module.exports = router;
