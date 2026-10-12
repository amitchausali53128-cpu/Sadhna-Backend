const mongoose = require("mongoose");
const DailySadhana = require("../models/DailySadhana");
const calculateMarks = require("../utils/marksCalculator");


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
    })
      .sort({
        date: 1,
      });

    const graphData = records.map((record) => {
      const marks = calculateMarks(record);

      return {
        date: record.date,
        marks: marks.obtained,
        maximumMarks: marks.maximum,
      };
    });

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

    const records = await DailySadhana.find({ userId });

    // No records found
    if (records.length === 0) {
      return res.status(200).json({
        totalDays: 0,
        totalMarks: 0,
        averageMarks: 0,
        highestMarks: 0,
        lowestMarks: 0,
      });
    }

    const marks = records.map((record) => calculateMarks(record).obtained);
    const totalMarks = marks.reduce((total, value) => total + value, 0);
    const highestMarks = Math.max(...marks);
    const lowestMarks = Math.min(...marks);

    res.status(200).json({
      totalDays: marks.length,
      totalMarks,

      averageMarks: Number(
        (totalMarks / marks.length).toFixed(2)
      ),

      highestMarks,
      lowestMarks,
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