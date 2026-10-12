const DURATION_THRESHOLDS = [
  [5, 0],
  [15, 1],
  [30, 2],
  [45, 3],
  [60, 4],
];

const getThresholdMarks = (value, thresholds, aboveMaximumMarks) => {
  for (const [threshold, marks] of thresholds) {
    if (value <= threshold) {
      return marks;
    }
  }

  return aboveMaximumMarks;
};

const parseTimeInMinutes = (value) => {
  if (typeof value !== "string") {
    return null;
  }

  const time = value.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!time) {
    return null;
  }

  let hours = Number(time[1]);
  const minutes = Number(time[2]);
  const meridiem = time[3]?.toUpperCase();

  if (minutes > 59 || hours > (meridiem ? 12 : 23)) {
    return null;
  }

  if (meridiem) {
    if (hours === 12) {
      hours = 0;
    }
    if (meridiem === "PM") {
      hours += 12;
    }
  }

  return hours * 60 + minutes;
};

const getTimeMarks = (value, thresholds) => {
  const minutes = parseTimeInMinutes(value);
  return minutes === null ? 0 : getThresholdMarks(minutes, thresholds, 0);
};

const getDuration = (activities = []) =>
  activities.reduce(
    (total, activity) => total + (Number(activity.durationMinutes) || 0),
    0
  );

const getDurationMarks = (duration) =>
  getThresholdMarks(duration, DURATION_THRESHOLDS, 5);

const getRoundsMarks = (rounds) => {
  const numberOfRounds = Number(rounds) || 0;

  if (numberOfRounds <= 1) return 0;
  if (numberOfRounds <= 4) return 1;
  if (numberOfRounds <= 8) return 2;
  if (numberOfRounds <= 12) return 3;
  if (numberOfRounds <= 16) return 4;
  return 5;
};

const calculateMarks = (sadhana) => {
  const breakdown = {
    chanting: getRoundsMarks(sadhana.chantingRounds),
    chantingFinishTime: getTimeMarks(sadhana.morningProgram?.chantEndTime, [
      [8 * 60, 5],
      [10 * 60, 4],
      [12 * 60, 3],
      [18 * 60, 2],
      [22 * 60, 1],
    ]),
    sleepTime: getTimeMarks(sadhana.sleepWake?.sleepTime, [
      [21 * 60 + 30, 5],
      [22 * 60, 4],
      [22 * 60 + 30, 3],
      [23 * 60, 2],
      [23 * 60 + 30, 1],
    ]),
    wakeUpTime: getTimeMarks(sadhana.sleepWake?.wakeUpTime, [
      [4 * 60, 5],
      [4 * 60 + 30, 4],
      [5 * 60, 3],
      [5 * 60 + 30, 2],
      [6 * 60, 1],
    ]),
    morningProgram: getDurationMarks(
      Number(sadhana.morningProgram?.durationMinutes) || 0
    ),
    reading: getDurationMarks(getDuration(sadhana.activities?.reading)),
    hearing: getDurationMarks(getDuration(sadhana.activities?.hearing)),
    dayRest: getThresholdMarks(
      Number(sadhana.miscellaneous?.restDurationMinutes) || 0,
      [
        [20, 5],
        [40, 4],
        [60, 3],
        [80, 2],
        [100, 1],
      ],
      0
    ),
    preaching: getDurationMarks(getDuration(sadhana.activities?.preaching)),
    service: getDurationMarks(
      getDuration(sadhana.activities?.devotionalServices)
    ),
  };

  return {
    obtained: Object.values(breakdown).reduce((total, marks) => total + marks, 0),
    maximum: 50,
    breakdown,
  };
};

module.exports = calculateMarks;
