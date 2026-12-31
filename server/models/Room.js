const mongoose = require("mongoose");

const roomSchema = new mongoose.Schema(
  {
    name: { 
        type: String, 
        default: "" }, // Group name (1-on-1 DM ke liye empty)
    isGroup: { 
        type: Boolean, 
        default: false },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Room", roomSchema);