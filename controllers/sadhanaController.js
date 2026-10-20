const DailySadhana = require("../models/DailySadhana");
const calculateMarks = require("../utils/marksCalculator");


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
      activities,
      miscellaneous,
      reflectionNotes,
    } = req.body;

    const sadhana = await DailySadhana.findOneAndUpdate(
      {
        userId,
        date,
      },
      {
        sleepWake,
        morningProgram,
        chantingRounds,
        activities,
        miscellaneous,
        reflectionNotes,
      },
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