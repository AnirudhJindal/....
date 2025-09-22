const mongoose = require("mongoose");

const ScanResultSchema = new mongoose.Schema({
  issueId: String,
  resourceType: String,  // S3 / SecurityGroup / IAM
  resourceId: String,
  description: String,
  severity: String,
  status: { type: String, default: "unresolved" },
  remediation: { type: Object, default: null },
  validation: {
    status: { type: String, enum: ["pending", "pass", "fail"], default: "pending" },
    details: String
  },
  metadata: {
    type: Object,  // flexible — can store protocol/ports OR IAM source OR other info
    default: {}
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("ScanResult", ScanResultSchema);
