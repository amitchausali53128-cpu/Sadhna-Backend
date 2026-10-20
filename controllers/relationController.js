const router = require("express").Router();
const Relation = require("../models/Relation");
const User = require("../models/User");

// Create a new relation
router.post("/", async (req, res) => {
  try {
    const { adminId, studentIds } = req.body;

    // Check if the admin exists and has the correct role
    const admin = await User.findById(adminId);
    if (!admin || admin.role !== "admin") {
      return res.status(400).json({ message: "Invalid admin ID" });
    }

    // Check if all students exist and have the correct role
    for (const studentId of studentIds) {
      const student = await User.findById(studentId);
      if (!student || student.role !== "student") {
        return res.status(400).json({ message: `Invalid student ID: ${studentId}` });
      }
      const adminAlreadyExists = student.admins.some(
        (studentAdminId) => studentAdminId.toString() === adminId.toString()
      );

      if (!adminAlreadyExists) {
        student.admins.push(adminId);
        await student.save();
      }
    }

    const existingRelation = await Relation.findOne({ adminId });

    if (!existingRelation) {
      const newRelation = new Relation({ adminId, studentIds });
      await newRelation.save();
      return res.status(200).json(newRelation);
    }

    const updatedRelation = await Relation.findOneAndUpdate(
      { adminId },
      { $addToSet: { studentIds: { $each: studentIds } } },
      { new: true }
    );

    return res.status(200).json(updatedRelation);

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get all relations
router.get("/", async (req, res) => {
  try {
    const relations = await Relation.find().populate("adminId studentIds");
    res.status(200).json(relations);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post("/getStudents", async (req, res) =>{
  try{
    const { adminId } = req.body;
    const relation = await Relation.findOne({ adminId }).populate("studentIds");
    if (!relation) {
      return res.status(404).json({ message: "No relation found for this admin" });
    }
    res.status(200).json(relation.studentIds);
  }
  catch (error) {
    res.status(500).json({ message: error.message });
  }
})
module.exports = router;