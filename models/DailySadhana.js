const mongoose = require("mongoose");

/*
  Reusable schema for activities such as:
  - Hearing
  - Reading
  - Preaching
  - Devotional Services
  - Special Events
  - Other Activities
*/
const activitySchema = new mongoose.Schema(
  {
    activityName: {
      type: String,
      trim: true,
      default: "",
    },

    durationMinutes: {
      type: Number,
      min: 0,
      default: 0,
    },
  },
  { _id: false }
);

const roundDurationSchema = new mongoose.Schema(
  {
    minutes: {
      type: Number,
      min: 0,
      default: 0,
    },
    seconds: {
      type: Number,
      min: 0,
      max: 59,
      default: 0,
    },
  },
  { _id: false }
);


const dailySadhanaSchema = new mongoose.Schema(
  {
    /*
      Student who submitted this sadhana
    */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },


    /*
      One record for one student on one day

      Example:
      2026-09-26
    */
    date: {
      type: String,
      required: true,
    },


    /*
      Sleep & Wake Routine
    */
    sleepWake: {
      wakeUpTime: {
        type: String,
        default: "",
      },

      sleepTime: {
        type: String,
        default: "",
      },
    },


    /*
      Chanting & Morning Program
    */
    morningProgram: {
      durationMinutes: {
        type: Number,
        min: 0,
        default: 0,
      },

      chantStartTime: {
        type: String,
        default: "",
      },

      chantEndTime: {
        type: String,
        default: "",
      },

      attendance: {
        type: Boolean,
        default: false,
      },
    },


    /*
      Number of chanting rounds

      This is stored as daily information,
      but it is NOT the value used for the main graph.
    */
    chantingRounds: {
      type: Number,
      min: 0,
      default: 0,
    },

    /*
      Time taken (minutes & seconds) for each logged round
      Independent of chantingRounds
    */
    roundDurations: {
      type: [roundDurationSchema],
      default: [],
    },


    /*
      Hearing, Reading, Preaching & Services
    */
    activities: {
      hearing: {
        type: [activitySchema],
        default: [],
      },

      reading: {
        type: [activitySchema],
        default: [],
      },

      preaching: {
        type: [activitySchema],
        default: [],
      },

      devotionalServices: {
        type: [activitySchema],
        default: [],
      },
    },


    /*
      Miscellaneous & Notes
    */
    miscellaneous: {
      restDurationMinutes: {
        type: Number,
        min: 0,
        default: 0,
      },

      specialEvents: {
        type: [activitySchema],
        default: [],
      },

      otherActivities: {
        type: [activitySchema],
        default: [],
      },
    },


    /*
      Reflection
    */
    reflectionNotes: {
      type: String,
      trim: true,
      default: "",
    },


    /*
      DAILY MARKS

      Example:

      obtained = 41
      maximum = 50

      breakdown is optional but useful if
      you want to show how the student got the score.
    */
    marks: {
      obtained: {
        type: Number,
        min: 0,
        default: 0,
      },

      maximum: {
        type: Number,
        min: 1,
        default: 50,
      },

      breakdown: {
        chanting: {
          type: Number,
          min: 0,
          default: 0,
        },

        chantingFinishTime: {
          type: Number,
          min: 0,
          default: 0,
        },

        sleepTime: {
          type: Number,
          min: 0,
          default: 0,
        },

        wakeUpTime: {
          type: Number,
          min: 0,
          default: 0,
        },

        morningProgram: {
          type: Number,
          min: 0,
          default: 0,
        },

        hearing: {
          type: Number,
          min: 0,
          default: 0,
        },

        reading: {
          type: Number,
          min: 0,
          default: 0,
        },

        preaching: {
          type: Number,
          min: 0,
          default: 0,
        },

        service: {
          type: Number,
          min: 0,
          default: 0,
        },

        devotionalServices: {
          type: Number,
          min: 0,
          default: 0,
        },

        dayRest: {
          type: Number,
          min: 0,
          default: 0,
        },

        sleepWake: {
          type: Number,
          min: 0,
          default: 0,
        },
      },
    },
  },

  {
    timestamps: true,
  }
);


/*
  One sadhana record per student per day

  Student A + 2026-09-26 -> allowed once
  Student A + 2026-09-26 -> duplicate NOT allowed

  Student A + 2026-09-27 -> allowed
  Student B + 2026-09-26 -> allowed
*/
dailySadhanaSchema.index(
  {
    userId: 1,
    date: 1,
  },
  {
    unique: true,   
  }
);


module.exports = mongoose.model(
  "DailySadhana",
  dailySadhanaSchema
);