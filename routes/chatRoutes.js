const router = require("express").Router();
const authMiddleware = require("../middleware/authMiddleware");
const {
  getSadhuHistory,
  sendSadhuMessage,
  clearSadhuHistory,
} = require("../controllers/chatController");

router.get("/sadhu", authMiddleware, getSadhuHistory);
router.post("/sadhu", authMiddleware, sendSadhuMessage);
router.delete("/sadhu", authMiddleware, clearSadhuHistory);

module.exports = router;
