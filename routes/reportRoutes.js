const router = require("express").Router();

const {
  getMarksGraph,
  getMarksSummary,
} = require("../controllers/reportController");

const authMiddleware = require("../middleware/authMiddleware");


// Data for graph
router.get(
  "/marks-graph",
  authMiddleware,
  getMarksGraph
);


// Overall marks summary
router.get(
  "/marks-summary",
  authMiddleware,
  getMarksSummary
);


module.exports = router;