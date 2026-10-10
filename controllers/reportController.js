const mongoose = require("mongoose");
const DailySadhana = require("../models/DailySadhana");


// =====================================================
// MARKS GRAPH
// =====================================================

const getMarksGraph = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(
      req.user.userId
    );

    const records = await DailySadhana.find({
      userId,
      "marks.obtained": {
        $exists: true,
      },
    })
      .select("date marks")
      .sort({
        date: 1,
      });

    const graphData = records.map((record) => ({
      date: record.date,
      marks: record.marks.obtained,
      maximumMarks: record.marks.maximum,
    }));

    res.status(200).json(graphData);

  } catch (error) {
    console.error("Marks graph error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


// =====================================================
// MARKS SUMMARY
// =====================================================

const getMarksSummary = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(
      req.user.userId
    );

    const result = await DailySadhana.aggregate([
      {
        $match: {
          userId,
          "marks.obtained": {
            $exists: true,
          },
        },
      },

      {
        $group: {
          _id: null,

          totalDays: {
            $sum: 1,
          },

          totalMarks: {
            $sum: "$marks.obtained",
          },

          averageMarks: {
            $avg: "$marks.obtained",
          },

          highestMarks: {
            $max: "$marks.obtained",
          },

          lowestMarks: {
            $min: "$marks.obtained",
          },
        },
      },
    ]);

    // No records found
    if (result.length === 0) {
      return res.status(200).json({
        totalDays: 0,
        totalMarks: 0,
        averageMarks: 0,
        highestMarks: 0,
        lowestMarks: 0,
      });
    }

    const summary = result[0];

    res.status(200).json({
      totalDays: summary.totalDays,

      totalMarks: summary.totalMarks,

      averageMarks: Number(
        summary.averageMarks.toFixed(2)
      ),

      highestMarks: summary.highestMarks,

      lowestMarks: summary.lowestMarks,
    });

  } catch (error) {
    console.error("Marks summary error:", error);

    res.status(500).json({
      message: "Server error",
    });
  }
};


module.exports = {
  getMarksGraph,
  getMarksSummary,
};