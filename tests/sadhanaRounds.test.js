const test = require("node:test");
const assert = require("node:assert/strict");

const DailySadhana = require("../models/DailySadhana");
const {
  upsertUserSadhana,
  buildShareReportText,
} = require("../services/sadhanaService");

test("upsertUserSadhana stores minutes & seconds per round independently of chantingRounds", async () => {
  const origFindOne = DailySadhana.findOne;
  const origSave = DailySadhana.prototype.save;

  DailySadhana.findOne = async () => null;
  DailySadhana.prototype.save = async function () {
    return this;
  };

  try {
    const result = await upsertUserSadhana(
      "507f1f77bcf86cd799439011",
      "2026-12-27",
      {
        chantingRounds: 16,
        roundDurations: [
          { minutes: 7, seconds: 20 },
          { minutes: 6, seconds: 75 }, // normalizes to 7m 15s
          { minutes: 0, seconds: 0 }, // ignored empty entry
        ],
      }
    );

    assert.equal(result.sadhana.chantingRounds, 16);
    assert.deepEqual(result.sadhana.roundDurations, [
      { minutes: 7, seconds: 20 },
      { minutes: 7, seconds: 15 },
    ]);
  } finally {
    DailySadhana.findOne = origFindOne;
    DailySadhana.prototype.save = origSave;
  }
});

test("buildShareReportText formats minutes & seconds per round, total, and average", async () => {
  const origFind = DailySadhana.find;

  DailySadhana.find = () => ({
    sort: async () => [
      {
        date: "2026-12-27",
        sleepWake: { wakeUpTime: "04:30", sleepTime: "22:00" },
        morningProgram: {
          chantStartTime: "05:00",
          chantEndTime: "05:30",
          attendance: true,
          durationMinutes: 60,
        },
        chantingRounds: 16,
        roundDurations: [
          { minutes: 7, seconds: 20 },
          { minutes: 8, seconds: 0 },
          { minutes: 6, seconds: 45 },
        ],
        activities: {},
        miscellaneous: {},
        marks: { obtained: 34, maximum: 50 },
      },
    ],
  });

  try {
    const res = await buildShareReportText(
      { _id: "507f1f77bcf86cd799439011", name: "Arjuna" },
      "2026-12-27",
      "2026-12-27"
    );

    assert.match(res.reportText, /📿 Chanting: 16 rounds/);
    assert.match(
      res.reportText,
      /⏱️ Round Times: R1: 7m 20s, R2: 8m, R3: 6m 45s \(Total: 22m 5s \| Avg: 7m 22s\)/
    );
  } finally {
    DailySadhana.find = origFind;
  }
});
