require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const scanner = require("./services/scanner");
const remediator = require("./services/remediator");
const validator = require("./services/validator");
const ScanResult = require("./models/ScanResult");

const app = express();
app.use(cors());
app.use(express.json());

// ============ DB =============
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch(e => console.error("❌ Mongo error", e));

// ============ Helpers ============
const asyncHandler = fn => (req, res) =>
  fn(req, res).catch(e => {
    console.error("Route error:", e);
    res.status(500).json({ ok: false, error: e.message });
  });

function registerResourceRoutes(resource, { scan, fix, validate }) {
  if (scan) app.post(`/scan-${resource}`, asyncHandler(async (req, res) => {
    const results = await scan(req);
    res.json({ ok: true, results });
  }));

  if (fix) app.post(`/fix-${resource}/:id`, asyncHandler(async (req, res) => {
    const result = await fix(req.params.id, req);
    res.json({ ok: true, result });
  }));

  if (validate) app.post(`/validate-${resource}/:id`, asyncHandler(async (req, res) => {
    const result = await validate(req.params.id, req);
    res.json({ ok: true, result });
  }));
}

// ============ Route Registration ============
registerResourceRoutes("bucket", {
  scan: scanner.scanPublicBuckets,
  fix: remediator.remediateBucket,
  validate: validator.validateBucket,
});

registerResourceRoutes("sg", {
  scan: scanner.scanOpenSecurityGroups,
  fix: remediator.remediateSecurityGroup,
  validate: validator.validateSecurityGroup,
});

registerResourceRoutes("iam-mfa", {
  scan: scanner.scanIamUsersWithoutMfa,
  fix: remediator.remediateIamUserMfa,
  validate: validator.validateIamUserMfa,
});

registerResourceRoutes("cloudtrail", {
  scan: scanner.scanCloudTrail,
  fix: remediator.remediateCloudTrail,
  validate: validator.validateCloudTrail,
});

registerResourceRoutes("iam-admin", {
  scan: scanner.scanIamAdmins,
  fix: remediator.remediateIamAdmin,
  validate: validator.validateIamAdmin,
});

registerResourceRoutes("access-key", {
  scan: scanner.scanOldAccessKeys,
  fix: remediator.remediateOldAccessKey,
  validate: validator.validateOldAccessKey,
});

registerResourceRoutes("root", {
  scan: scanner.scanRootAccountUsage,
  fix: remediator.remediateRootAccountUsage,
  validate: validator.validateRootAccountUsage,
});

registerResourceRoutes("rds", {
  scan: scanner.scanRdsPublicAccess,
  fix: remediator.remediateRdsPublicAccess,
  validate: validator.validateRdsPublicAccess,
});

registerResourceRoutes("rds-encryption", {
  scan: scanner.scanRdsEncryption,
  fix: remediator.remediateRdsEncryption,
  validate: validator.validateRdsEncryption,
});

registerResourceRoutes("ebs", {
  scan: scanner.scanEbsEncryption,
  fix: remediator.remediateEbsEncryption,
  validate: validator.validateEbsEncryption,
});

registerResourceRoutes("s3-encryption", {
  scan: scanner.scanS3Encryption,
  fix: remediator.remediateS3Encryption,
  validate: validator.validateS3Encryption,
});

registerResourceRoutes("iam-password-policy", {
  scan: scanner.scanIamPasswordPolicy,
  fix: remediator.remediateIamPasswordPolicy,
  validate: validator.validateIamPasswordPolicy,
});

// ============ Unified Endpoints ============

// 🔹 Scan all resources
app.post("/scan-all", asyncHandler(async (req, res) => {
  const results = {};
  results.buckets = await scanner.scanPublicBuckets();
  results.sgs = await scanner.scanOpenSecurityGroups();
  results.iamMfa = await scanner.scanIamUsersWithoutMfa();
  results.cloudtrail = await scanner.scanCloudTrail();
  results.iamAdmins = await scanner.scanIamAdmins();
  results.accessKeys = await scanner.scanOldAccessKeys();
  results.root = await scanner.scanRootAccountUsage();
  results.rds = await scanner.scanRdsPublicAccess();
  results.rdsEnc = await scanner.scanRdsEncryption();
  results.ebs = await scanner.scanEbsEncryption();
  results.s3Enc = await scanner.scanS3Encryption();
  results.iamPwdPolicy = await scanner.scanIamPasswordPolicy();
  res.json({ ok: true, results });
}));

// 🔹 Get all scan results
app.get("/scans", asyncHandler(async (req, res) => {
  const results = await ScanResult.find().sort({ createdAt: -1 });
  res.json(results);
}));

// 🔹 Unified fix endpoint
app.post("/fix/:id", asyncHandler(async (req, res) => {
  const issue = await ScanResult.findById(req.params.id);
  if (!issue) return res.status(404).json({ ok: false, error: "Issue not found" });

  let result;

  switch (issue.resourceType) {
    case "S3":
      result = issue.issueId.includes("UNENCRYPTED")
        ? await remediator.remediateS3Encryption(issue._id)
        : await remediator.remediateBucket(issue._id);
      break;
    case "SecurityGroup":
      result = await remediator.remediateSecurityGroup(issue._id);
      break;
    case "IAM-User":
    case "IAM-Role":
      result = await remediator.remediateIamAdmin(issue._id, req.query.downgrade === "true");
      break;
    case "IAM-AccessKey":
      result = await remediator.remediateOldAccessKey(issue._id, req.query.delete === "true");
      break;
    case "CloudTrail":
      result = await remediator.remediateCloudTrail(issue._id);
      break;
    case "RDS":
      result = issue.issueId.includes("UNENCRYPTED")
        ? await remediator.remediateRdsEncryption(issue._id)
        : await remediator.remediateRdsPublicAccess(issue._id);
      break;
    case "EBS":
      result = await remediator.remediateEbsEncryption(issue._id);
      break;
    case "IAM":
      if (issue.issueId.includes("PASSWORD-POLICY")) {
        result = await remediator.remediateIamPasswordPolicy(issue._id);
      } else if (issue.issueId.includes("ROOT-USAGE")) {
        result = await remediator.remediateRootAccountUsage(issue._id);
      } else if (issue.issueId.includes("MFA")) {
        result = await remediator.remediateIamUserMfa(issue._id);
      }
      break;
    default:
      return res.status(400).json({ ok: false, error: "Unsupported resource type" });
  }

  res.json({ ok: true, result });
}));

// 🔹 Unified validate endpoint
app.post("/validate/:id", asyncHandler(async (req, res) => {
  const issue = await ScanResult.findById(req.params.id);
  if (!issue) return res.status(404).json({ ok: false, error: "Issue not found" });

  let result;

  switch (issue.resourceType) {
    case "S3":
      result = issue.issueId.includes("UNENCRYPTED")
        ? await validator.validateS3Encryption(issue._id)
        : await validator.validateBucket(issue._id);
      break;
    case "SecurityGroup":
      result = await validator.validateSecurityGroup(issue._id);
      break;
    case "IAM-User":
    case "IAM-Role":
      result = await validator.validateIamAdmin(issue._id, req.query.downgrade === "true");
      break;
    case "IAM-AccessKey":
      result = await validator.validateOldAccessKey(issue._id, req.query.delete === "true");
      break;
    case "CloudTrail":
      result = await validator.validateCloudTrail(issue._id);
      break;
    case "RDS":
      result = issue.issueId.includes("UNENCRYPTED")
        ? await validator.validateRdsEncryption(issue._id)
        : await validator.validateRdsPublicAccess(issue._id);
      break;
    case "EBS":
      result = await validator.validateEbsEncryption(issue._id);
      break;
    case "IAM":
      if (issue.issueId.includes("PASSWORD-POLICY")) {
        result = await validator.validateIamPasswordPolicy(issue._id);
      } else if (issue.issueId.includes("ROOT-USAGE")) {
        result = await validator.validateRootAccountUsage(issue._id);
      } else if (issue.issueId.includes("MFA")) {
        result = await validator.validateIamUserMfa(issue._id);
      }
      break;
    default:
      return res.status(400).json({ ok: false, error: "Unsupported resource type" });
  }

  res.json({ ok: true, result });
}));

// ============ Misc ============
app.get("/health", (req, res) => res.json({ ok: true }));

// Start
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`🚀 Backend running on ${PORT}`));
