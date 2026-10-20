const mongoose = require('mongoose');

const relationSchema = new mongoose.Schema(
    {
        adminId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        studentIds: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User'
            }
        ]
    }
)

const Relation = mongoose.model('Relation', relationSchema);
module.exports = Relation;