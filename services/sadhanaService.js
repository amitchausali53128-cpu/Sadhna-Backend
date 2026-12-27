const DailySadhana = require("../models/DailySadhana");
const Relation = require("../models/Relation");
const User = require("../models/User");
const calculateMarks = require("../utils/marksCalculator");

const IST_TIMEZONE = "Asia/Kolkata";

function getISTDateString(offsetDays = 0) {
  const now = new Date();
  // Shift by offsetDays in milliseconds after getting IST calendar date
  const istParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(istParts.find((p) => p.type === "year").value);
  const month = Number(istParts.find((p) => p.type === "month").value);
  const day = Number(istParts.find((p) => p.type === "day").value);

  const utcDate = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return utcDate.toISOString().split("T")[0];
}

function getISTWeekday(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "long",
    timeZone: "UTC",
  });
}

function isValidDateString(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function formatDateHuman(dateStr) {
  if (!isValidDateString(dateStr)) return dateStr;
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Normalize time strings like "4:30 am", "04:30", "10:15 PM", "22:00"
 * into "HH:MM" 24-hour format compatible with marksCalculator & ClockPicker.
 */
function normalizeTimeHHMM(value) {
  if (value === undefined || value === null) return undefined;
  const raw = String(value).trim();
  if (!raw) return "";

  const match = raw.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return undefined;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();

  if (minutes < 0 || minutes > 59) return undefined;
  if (meridiem) {
    if (hours < 1 || hours > 12) return undefined;
    if (hours === 12) hours = 0;
    if (meridiem === "PM") hours += 12;
  } else if (hours < 0 || hours > 23) {
    return undefined;
  }

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function mergeActivityEntry(existingArray, newName, newDuration) {
  const current = Array.isArray(existingArray) && existingArray[0]
    ? {
        activityName: existingArray[0].activityName || "",
        durationMinutes: Number(existingArray[0].durationMinutes) || 0,
      }
    : { activityName: "", durationMinutes: 0 };

  const hasName = newName !== undefined && newName !== null;
  const hasDuration = newDuration !== undefined && newDuration !== null;

  if (!hasName && !hasDuration) {
    return existingArray || [];
  }

  const activityName = hasName ? String(newName).trim() : current.activityName;
  const durationMinutes = hasDuration
    ? Math.max(0, Number(newDuration) || 0)
    : current.durationMinutes;

  if (!activityName && durationMinutes === 0) {
    return [];
  }

  return [{ activityName, durationMinutes }];
}

function normalizeRoundDurations(durations) {
  if (!Array.isArray(durations)) return [];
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

function formatDurationMS(totalSeconds) {
  const secs = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  if (mins > 0 && remSecs > 0) return `${mins}m ${remSecs}s`;
  if (mins > 0) return `${mins}m`;
  return `${remSecs}s`;
}

function serializeSadhana(doc) {
  if (!doc) return null;
  return {
    date: doc.date,
    sleepWake: {
      wakeUpTime: doc.sleepWake?.wakeUpTime || "",
      sleepTime: doc.sleepWake?.sleepTime || "",
    },
    morningProgram: {
      chantStartTime: doc.morningProgram?.chantStartTime || "",
      chantEndTime: doc.morningProgram?.chantEndTime || "",
      attendance: Boolean(doc.morningProgram?.attendance),
      durationMinutes: doc.morningProgram?.durationMinutes || 0,
    },
    chantingRounds: doc.chantingRounds || 0,
    roundDurations: normalizeRoundDurations(doc.roundDurations),
    activities: {
      hearing: doc.activities?.hearing || [],
      reading: doc.activities?.reading || [],
      preaching: doc.activities?.preaching || [],
      devotionalServices: doc.activities?.devotionalServices || [],
    },
    miscellaneous: {
      restDurationMinutes: doc.miscellaneous?.restDurationMinutes || 0,
      specialEvents: doc.miscellaneous?.specialEvents || [],
      otherActivities: doc.miscellaneous?.otherActivities || [],
    },
    reflectionNotes: doc.reflectionNotes || "",
    marks: doc.marks || calculateMarks(doc),
  };
}

async function getUserSadhanaByDate(userId, date) {
  const targetDate = date || getISTDateString(0);
  if (!isValidDateString(targetDate)) {
    return { error: `Invalid date "${targetDate}". Expected YYYY-MM-DD.` };
  }

  const record = await DailySadhana.findOne({ userId, date: targetDate });
  if (!record) {
    return { found: false, date: targetDate, sadhana: null };
  }

  return { found: true, date: targetDate, sadhana: serializeSadhana(record) };
}

async function upsertUserSadhana(userId, date, updates = {}) {
  const targetDate = date || getISTDateString(0);
  if (!isValidDateString(targetDate)) {
    return { error: `Invalid date "${targetDate}". Expected YYYY-MM-DD.` };
  }

  const todayIST = getISTDateString(0);
  if (targetDate > todayIST) {
    return {
      error: `Cannot log sadhana for a future date (${targetDate}). Today is ${todayIST}.`,
    };
  }

  let record = await DailySadhana.findOne({ userId, date: targetDate });
  const created = !record;

  if (!record) {
    record = new DailySadhana({
      userId,
      date: targetDate,
      sleepWake: { wakeUpTime: "", sleepTime: "" },
      morningProgram: {
        chantStartTime: "",
        chantEndTime: "",
        attendance: false,
        durationMinutes: 0,
      },
      chantingRounds: 0,
      roundDurations: [],
      activities: {
        hearing: [],
        reading: [],
        preaching: [],
        devotionalServices: [],
      },
      miscellaneous: {
        restDurationMinutes: 0,
        specialEvents: [],
        otherActivities: [],
      },
      reflectionNotes: "",
    });
  }

  // Sleep & wake
  const wakeUpTime = normalizeTimeHHMM(updates.wakeUpTime);
  if (wakeUpTime !== undefined) record.sleepWake.wakeUpTime = wakeUpTime;

  const sleepTime = normalizeTimeHHMM(updates.sleepTime);
  if (sleepTime !== undefined) record.sleepWake.sleepTime = sleepTime;

  // Chanting & morning program
  const chantStartTime = normalizeTimeHHMM(updates.chantStartTime);
  if (chantStartTime !== undefined) {
    record.morningProgram.chantStartTime = chantStartTime;
  }

  const chantEndTime = normalizeTimeHHMM(updates.chantEndTime);
  if (chantEndTime !== undefined) {
    record.morningProgram.chantEndTime = chantEndTime;
  }

  if (typeof updates.morningProgramAttendance === "boolean") {
    record.morningProgram.attendance = updates.morningProgramAttendance;
  }

  if (updates.morningProgramDurationMinutes !== undefined) {
    const mins = Math.max(0, Number(updates.morningProgramDurationMinutes) || 0);
    record.morningProgram.durationMinutes = mins;
    if (mins > 0 && updates.morningProgramAttendance === undefined) {
      record.morningProgram.attendance = true;
    }
  }

  if (updates.chantingRounds !== undefined) {
    record.chantingRounds = Math.max(0, Number(updates.chantingRounds) || 0);
  }

  if (Array.isArray(updates.roundDurations)) {
    record.roundDurations = normalizeRoundDurations(updates.roundDurations);
  }

  // Core activities
  record.activities.hearing = mergeActivityEntry(
    record.activities.hearing,
    updates.hearingName,
    updates.hearingDurationMinutes
  );
  record.activities.reading = mergeActivityEntry(
    record.activities.reading,
    updates.readingName,
    updates.readingDurationMinutes
  );
  record.activities.preaching = mergeActivityEntry(
    record.activities.preaching,
    updates.preachingName,
    updates.preachingDurationMinutes
  );
  record.activities.devotionalServices = mergeActivityEntry(
    record.activities.devotionalServices,
    updates.serviceName,
    updates.serviceDurationMinutes
  );

  // Miscellaneous
  if (updates.restDurationMinutes !== undefined) {
    record.miscellaneous.restDurationMinutes = Math.max(
      0,
      Number(updates.restDurationMinutes) || 0
    );
  }
  record.miscellaneous.specialEvents = mergeActivityEntry(
    record.miscellaneous.specialEvents,
    updates.specialEventName,
    updates.specialEventDurationMinutes
  );
  record.miscellaneous.otherActivities = mergeActivityEntry(
    record.miscellaneous.otherActivities,
    updates.otherActivityName,
    updates.otherActivityDurationMinutes
  );

  if (updates.reflectionNotes !== undefined && updates.reflectionNotes !== null) {
    record.reflectionNotes = String(updates.reflectionNotes).trim();
  }

  record.marks = calculateMarks(record);
  await record.save();

  return {
    created,
    date: targetDate,
    sadhana: serializeSadhana(record),
  };
}

async function deleteUserSadhana(userId, date) {
  if (!isValidDateString(date)) {
    return { error: `Invalid date "${date}". Expected YYYY-MM-DD.` };
  }

  const deleted = await DailySadhana.findOneAndDelete({ userId, date });
  if (!deleted) {
    return { deleted: false, date, message: `No sadhana record found for ${date}.` };
  }

  return { deleted: true, date, message: `Deleted sadhana record for ${date}.` };
}

async function getUserSadhanaSummary(userId, startDate, endDate) {
  const filter = { userId };

  if (startDate || endDate) {
    filter.date = {};
    if (startDate) {
      if (!isValidDateString(startDate)) {
        return { error: `Invalid startDate "${startDate}".` };
      }
      filter.date.$gte = startDate;
    }
    if (endDate) {
      if (!isValidDateString(endDate)) {
        return { error: `Invalid endDate "${endDate}".` };
      }
      filter.date.$lte = endDate;
    }
  }

  const records = await DailySadhana.find(filter).sort({ date: -1 });
  if (records.length === 0) {
    return {
      totalDays: 0,
      totalMarks: 0,
      averageMarks: 0,
      highestMarks: 0,
      lowestMarks: 0,
      totalRounds: 0,
      maximumPossibleMarksPerDay: 50,
      recentRecords: [],
    };
  }

  const marksList = records.map((r) => calculateMarks(r).obtained);
  const totalMarks = marksList.reduce((sum, val) => sum + val, 0);
  const totalRounds = records.reduce(
    (sum, r) => sum + (Number(r.chantingRounds) || 0),
    0
  );

  return {
    totalDays: records.length,
    totalMarks,
    averageMarks: Number((totalMarks / records.length).toFixed(2)),
    highestMarks: Math.max(...marksList),
    lowestMarks: Math.min(...marksList),
    totalRounds,
    maximumPossibleMarksPerDay: 50,
    recentRecords: records.slice(0, 7).map((r) => ({
      date: r.date,
      marks: calculateMarks(r).obtained,
      maximum: 50,
      chantingRounds: r.chantingRounds || 0,
    })),
  };
}

async function buildShareReportText(user, startDate, endDate) {
  const today = getISTDateString(0);
  const start = startDate || today;
  const end = endDate || start;

  if (!isValidDateString(start) || !isValidDateString(end)) {
    return { error: "Invalid start or end date. Expected YYYY-MM-DD." };
  }
  if (start > end) {
    return { error: "Start date cannot be after end date." };
  }

  const startMs = new Date(`${start}T00:00:00Z`).getTime();
  const endMs = new Date(`${end}T00:00:00Z`).getTime();
  const dayCount = Math.floor((endMs - startMs) / 86400000) + 1;

  if (dayCount > 31) {
    return { error: "Report range cannot exceed 31 days at once." };
  }

  const records = await DailySadhana.find({
    userId: user._id,
    date: { $gte: start, $lte: end },
  }).sort({ date: 1 });

  const byDate = new Map(records.map((r) => [r.date, r]));

  let reportText = `🦚 *Sadhana Report (${formatDateHuman(start)} to ${formatDateHuman(end)})* 🦚\nName : *${user.name}*\n\n`;

  for (let i = 0; i < dayCount; i++) {
    const current = new Date(startMs + i * 86400000).toISOString().split("T")[0];
    const data = byDate.get(current);

    reportText += `📅 *Date: ${formatDateHuman(current)}*\n`;
    if (!data) {
      reportText += `_No sadhana submitted for this date._\n\n`;
      continue;
    }

    const sleep = data.sleepWake || {};
    const mp = data.morningProgram || {};
    const acts = data.activities || {};
    const marks = data.marks || calculateMarks(data);

    reportText += `⏰ Sleep: Wake ${sleep.wakeUpTime || "—"} | Sleep ${sleep.sleepTime || "—"}\n`;
    reportText += `📿 Chanting: ${data.chantingRounds || 0} rounds (${mp.chantStartTime || "—"} - ${mp.chantEndTime || "—"})\n`;
    const roundTimes = normalizeRoundDurations(data.roundDurations);
    if (roundTimes.length > 0) {
      const totalSeconds = roundTimes.reduce(
        (sum, r) => sum + r.minutes * 60 + r.seconds,
        0
      );
      const avgSeconds = Math.round(totalSeconds / roundTimes.length);
      const perRoundText = roundTimes
        .map((r, idx) => `R${idx + 1}: ${formatDurationMS(r.minutes * 60 + r.seconds)}`)
        .join(", ");
      reportText += `⏱️ Round Times: ${perRoundText} (Total: ${formatDurationMS(totalSeconds)} | Avg: ${formatDurationMS(avgSeconds)})\n`;
    }
    reportText += `🌅 Morning Program: ${mp.durationMinutes || 0} mins (Attended: ${mp.attendance ? "Yes" : "No"})\n`;

    if (acts.hearing?.length && acts.hearing[0].activityName) {
      reportText += `🎧 Hearing: ${acts.hearing[0].activityName} (${acts.hearing[0].durationMinutes}m)\n`;
    }
    if (acts.reading?.length && acts.reading[0].activityName) {
      reportText += `📖 Reading: ${acts.reading[0].activityName} (${acts.reading[0].durationMinutes}m)\n`;
    }
    if (acts.preaching?.length && acts.preaching[0].activityName) {
      reportText += `👥 Preaching: ${acts.preaching[0].activityName} (${acts.preaching[0].durationMinutes}m)\n`;
    }
    if (acts.devotionalServices?.length && acts.devotionalServices[0].activityName) {
      reportText += `🌸 Service: ${acts.devotionalServices[0].activityName} (${acts.devotionalServices[0].durationMinutes}m)\n`;
    }
    if (marks.obtained !== undefined) {
      reportText += `🏆 Score: ${marks.obtained}/${marks.maximum}\n`;
    }
    if (data.reflectionNotes) {
      reportText += `📝 Notes: ${data.reflectionNotes}\n`;
    }
    reportText += `-----------------------------------\n\n`;
  }

  return {
    startDate: start,
    endDate: end,
    dayCount,
    submittedDays: records.length,
    reportText: reportText.trim(),
  };
}

async function listMentorsForStudent(userId) {
  const [admins, student] = await Promise.all([
    User.find({ role: "admin" }).select("name email"),
    User.findById(userId).populate("admins", "name email"),
  ]);

  const connectedIds = new Set(
    (student?.admins || []).map((a) => String(a._id))
  );

  return {
    connectedMentors: (student?.admins || []).map((a) => ({
      id: String(a._id),
      name: a.name,
    })),
    availableMentors: admins
      .filter((a) => !connectedIds.has(String(a._id)))
      .map((a) => ({
        id: String(a._id),
        name: a.name,
      })),
  };
}

async function connectStudentToMentor(userId, mentorId) {
  if (!mentorId) {
    return { error: "mentorId is required." };
  }

  const [admin, student] = await Promise.all([
    User.findById(mentorId),
    User.findById(userId),
  ]);

  if (!admin || admin.role !== "admin") {
    return { error: "Invalid mentor ID." };
  }
  if (!student || student.role !== "student") {
    return { error: "Only student accounts can connect to a mentor." };
  }

  const alreadyConnected = (student.admins || []).some(
    (id) => String(id) === String(admin._id)
  );
  if (!alreadyConnected) {
    student.admins.push(admin._id);
    await student.save();
  }

  const existingRelation = await Relation.findOne({ adminId: admin._id });
  if (!existingRelation) {
    await Relation.create({ adminId: admin._id, studentIds: [student._id] });
  } else {
    await Relation.findOneAndUpdate(
      { adminId: admin._id },
      { $addToSet: { studentIds: student._id } }
    );
  }

  return {
    connected: true,
    mentor: { id: String(admin._id), name: admin.name },
    message: `Connected to mentor ${admin.name} successfully.`,
  };
}

module.exports = {
  getISTDateString,
  getISTWeekday,
  isValidDateString,
  formatDateHuman,
  normalizeTimeHHMM,
  getUserSadhanaByDate,
  upsertUserSadhana,
  deleteUserSadhana,
  getUserSadhanaSummary,
  buildShareReportText,
  listMentorsForStudent,
  connectStudentToMentor,
};
