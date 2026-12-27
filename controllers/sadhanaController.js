const DailySadhana = require("../models/DailySadhana");
const calculateMarks = require("../utils/marksCalculator");

function sanitizeRoundDurations(durations) {
  if (!Array.isArray(durations)) return undefined;

  return durations
    .map((entry) => {
      if (typeof entry === "number" || typeof entry === "string") {
        const totalSec = Math.max(0, Math.round((Number(entry) || 0) * 60));
        return {
          minutes: Math.floor(totalSec / 60),
          seconds: totalSec % 60,
        };
      }
      if (!entry || typeof entry !== "object") {
        return { minutes: 0, seconds: 0 };
      }
      const rawMins = Math.max(0, Math.trunc(Number(entry.minutes) || 0));
      const rawSecs = Math.max(0, Math.trunc(Number(entry.seconds) || 0));
      const totalSec = rawMins * 60 + rawSecs;
      return {
        minutes: Math.floor(totalSec / 60),
        seconds: totalSec % 60,
      };
    })
    .filter((entry) => entry.minutes > 0 || entry.seconds > 0);
}


// =====================================================
// CREATE DAILY SADHANA
// =====================================================

const createSadhana = async (req, res) => {
  try {
    const userId = req.user.userId;

    const {
      date,
      sleepWake,
      morningProgram,
      chantingRounds,
      roundDurations,
      activities,
      miscellaneous,
      reflectionNotes,
    } = req.body;

    // Basic validation
    if (!date) {
      return res.status(400).json({
        message: "Date is required",
      });
    }

    // Check if sadhana already exists for this date
    const existingSadhana = await DailySadhana.findOne({
      userId,
      date,
    });

    if (existingSadhana) {
      return res.status(400).json({
        message: "Sadhana already submitted for this date",
      });
    }

    // Create new record
    const sadhana = new DailySadhana({
      userId,
      date,

      sleepWake,

      morningProgram,

      chantingRounds,

      roundDurations: sanitizeRoundDurations(roundDurations) || [],

      activities,

      miscellaneous,

      reflectionNotes,
    });

    sadhana.marks = calculateMarks(sadhana);
    await sadhana.save();

    res.status(201).json({
      message: "Daily sadhana submitted successfully",
      sadhana,
    });

  } catch (error) {
    console.error("Create sadhana error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


// =====================================================
// GET ALL MY SADHANA
// =====================================================

const getMySadhana = async (req, res) => {
  try {
    const userId = req.user.userId;

    const sadhana = await DailySadhana.find({
      userId,
    }).sort({
      date: -1,
    });

    res.status(200).json(sadhana);

  } catch (error) {
    console.error("Get sadhana error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


// =====================================================
// GET SADHANA FOR A PARTICULAR DATE
// =====================================================

const getSadhanaByDate = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { date } = req.params;

    const sadhana = await DailySadhana.findOne({
      userId,
      date,
    });

    if (!sadhana) {
      return res.status(404).json({
        message: "No sadhana found for this date",
      });
    }

    res.status(200).json(sadhana);

  } catch (error) {
    console.error("Get sadhana by date error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};

const getSadhnaByDateForAdmin = async (req, res) =>{
   try {
    const {userId} = req.body;
    const { date } = req.params;

    const sadhana = await DailySadhana.findOne({
      userId,
      date,
    });

    if (!sadhana) {
      return res.status(404).json({
        message: "No sadhana found for this date",
      });
    }

    res.status(200).json(sadhana);

  } catch (error) {
    console.error("Get sadhana by date error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
}

const getAllSadhna = async (req, res) => {
  try {
    const sadhana = await DailySadhana.find({}).sort({
      date: -1,
    });

    res.status(200).json(sadhana);

  } catch (error) {
    console.error("Get all sadhana error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
}

// =====================================================
// UPDATE DAILY SADHANA
// =====================================================

const   updateSadhana = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { date } = req.params;

    const {
      sleepWake,
      morningProgram,
      chantingRounds,
      roundDurations,
      activities,
      miscellaneous,
      reflectionNotes,
    } = req.body;

    const updateFields = {
      sleepWake,
      morningProgram,
      chantingRounds,
      activities,
      miscellaneous,
      reflectionNotes,
    };

    const sanitizedRounds = sanitizeRoundDurations(roundDurations);
    if (sanitizedRounds !== undefined) {
      updateFields.roundDurations = sanitizedRounds;
    }

    const sadhana = await DailySadhana.findOneAndUpdate(
      {
        userId,
        date,
      },
      updateFields,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!sadhana) {
      return res.status(404).json({
        message: "Sadhana not found",
      });
    }

    sadhana.marks = calculateMarks(sadhana);
    await sadhana.save();

    res.status(200).json({
      message: "Sadhana updated successfully",
      sadhana,
    });

  } catch (error) {
    console.error("Update sadhana error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


// =====================================================
// DELETE DAILY SADHANA
// =====================================================

const deleteSadhana = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { date } = req.params;

    const sadhana = await DailySadhana.findOneAndDelete({
      userId,
      date,
    });

    if (!sadhana) {
      return res.status(404).json({
        message: "Sadhana not found",
      });
    }

    res.status(200).json({
      message: "Sadhana deleted successfully",
    });

  } catch (error) {
    console.error("Delete sadhana error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


module.exports = {
  createSadhana,
  getMySadhana,
  getSadhanaByDate,
  updateSadhana,
  deleteSadhana,

  getSadhnaByDateForAdmin,
  getAllSadhna,
};