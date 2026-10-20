const router = require("express").Router();

const {
  createSadhana,
  getMySadhana,
  getSadhanaByDate,
  updateSadhana,
  deleteSadhana,
  getSadhnaByDateForAdmin,
  getAllSadhna,
} = require("../controllers/sadhanaController.js");

const authMiddleware = require("../middleware/authMiddleware");


// Create today's sadhana
router.post(
  "/",
  authMiddleware,
  createSadhana
);

//Get all sadhana records for admin
router.get(
  "/all",
  authMiddleware,
  getAllSadhna
);

// Get all sadhana records of logged-in user
router.get(
  "/",
  authMiddleware,
  getMySadhana
);


// Get sadhana for a particular date
router.get(
  "/:date",
  authMiddleware,
  getSadhanaByDate
);

router.post(
  "/:date",
  authMiddleware,
  getSadhnaByDateForAdmin
)

// Update sadhana for a particular date
router.put(
  "/:date",
  authMiddleware,
  updateSadhana
);


// Delete sadhana for a particular date
router.delete(
  "/:date",
  authMiddleware,
  deleteSadhana
);


module.exports = router;