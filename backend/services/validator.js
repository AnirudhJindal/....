// services/validator.js
const AWS = require("aws-sdk");
const ScanResult = require("../models/ScanResult");

const s3 = new AWS.S3();
const ec2 = new AWS.EC2();
const iam = new AWS.IAM();
const rds = new AWS.RDS();
const cloudtrail = new AWS.CloudTrail();

/**
 * Helper → set validation result and persist (always returns plain JSON with _id)
 */
async function setValidation(issue, status, details, metadata = {}) {
  issue.validation = { status, details, metadata };
  const saved = await issue.save();
  return saved.toObject(); // ✅ ensures clean JSON response with _id
}

/**
 * Validate S3 bucket remediation
 */
async function validateBucket(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const pab = await s3.getPublicAccessBlock({ Bucket: issue.resourceId }).promise().catch(() => null);

    if (
      pab?.PublicAccessBlockConfiguration?.BlockPublicAcls &&
      pab?.PublicAccessBlockConfiguration?.BlockPublicPolicy &&
      pab?.PublicAccessBlockConfiguration?.IgnorePublicAcls &&
      pab?.PublicAccessBlockConfiguration?.RestrictPublicBuckets
    ) {
      return setValidation(issue, "pass", "Public access block enabled");
    }

    const status = await s3.getBucketPolicyStatus({ Bucket: issue.resourceId }).promise().catch(() => null);
    if (status?.PolicyStatus?.IsPublic) {
      return setValidation(issue, "fail", "Bucket policy still allows public access");
    }

    return setValidation(issue, "pass", "Bucket is private");
  } catch (e) {
    return setValidation(issue, "error", `Validation error: ${e.message}`);
  }
}

/**
 * Validate Security Group remediation
 */
async function validateSecurityGroup(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue || issue.resourceType !== "SecurityGroup") throw new Error("Not a Security Group issue");

  try {
    const res = await ec2.describeSecurityGroups({ GroupIds: [issue.resourceId] }).promise();
    const sg = res.SecurityGroups[0];

    const stillPublic = sg.IpPermissions.some((perm) =>
      perm.IpRanges.some((r) => r.CidrIp === "0.0.0.0/0")
    );

    return stillPublic
      ? setValidation(issue, "fail", "SG still allows 0.0.0.0/0")
      : setValidation(issue, "pass", "SG is private");
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate IAM user MFA
 */
async function validateIamUserMfa(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue || issue.resourceType !== "IAM") throw new Error("Not an IAM issue");

  try {
    const res = await iam.listMFADevices({ UserName: issue.resourceId }).promise();
    return res.MFADevices.length > 0
      ? setValidation(issue, "pass", "MFA is enabled")
      : setValidation(issue, "fail", "MFA is not enabled");
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate CloudTrail remediation
 */
async function validateCloudTrail(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue || issue.resourceType !== "CloudTrail") throw new Error("Not a CloudTrail issue");

  try {
    const res = await cloudtrail.describeTrails().promise();
    if (!res.trailList?.length) {
      return setValidation(issue, "fail", "No CloudTrail configured");
    }

    const trail = res.trailList[0];
    const status = await cloudtrail.getTrailStatus({ Name: trail.Name }).promise();
    const selectors = await cloudtrail.getEventSelectors({ TrailName: trail.Name }).promise();

    let problems = [];
    if (!status.IsLogging) problems.push("not logging");
    if (!trail.IsMultiRegionTrail) problems.push("not multi-region");
    const hasDataEvents = selectors.EventSelectors.some((sel) =>
      (sel.DataResources || []).some((r) =>
        ["AWS::S3::Object", "AWS::Lambda::Function"].includes(r.Type)
      )
    );
    if (!hasDataEvents) problems.push("no S3/Lambda data events");

    return problems.length
      ? setValidation(issue, "fail", `CloudTrail misconfigured: ${problems.join(", ")}`)
      : setValidation(issue, "pass", `CloudTrail ${trail.Name} is secure`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * IAM Admin helper
 */
function isFullAdminPolicy(doc) {
  const policy = typeof doc === "string" ? JSON.parse(doc) : doc;
  const stmts = Array.isArray(policy.Statement) ? policy.Statement : [policy.Statement];
  return stmts.some(
    (st) =>
      st.Effect === "Allow" &&
      (st.Action === "*" || (Array.isArray(st.Action) && st.Action.includes("*"))) &&
      (st.Resource === "*" || (Array.isArray(st.Resource) && st.Resource.includes("*")))
  );
}

/**
 * Validate IAM Admin remediation
 */
async function validateIamAdmin(issueId, downgrade = false) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  let stillAdmin = false;
  let hasPowerUser = false;

  try {
    if (issue.resourceType === "IAM-User") {
      const attached = await iam.listAttachedUserPolicies({ UserName: issue.resourceId }).promise();
      for (const p of attached.AttachedPolicies) {
        const pol = await iam.getPolicy({ PolicyArn: p.PolicyArn }).promise();
        const ver = await iam.getPolicyVersion({
          PolicyArn: p.PolicyArn,
          VersionId: pol.Policy.DefaultVersionId,
        }).promise();
        if (isFullAdminPolicy(ver.PolicyVersion.Document)) stillAdmin = true;
        if (p.PolicyName === "PowerUserAccess") hasPowerUser = true;
      }
    } else if (issue.resourceType === "IAM-Role") {
      const attached = await iam.listAttachedRolePolicies({ RoleName: issue.resourceId }).promise();
      for (const p of attached.AttachedPolicies) {
        const pol = await iam.getPolicy({ PolicyArn: p.PolicyArn }).promise();
        const ver = await iam.getPolicyVersion({
          PolicyArn: p.PolicyArn,
          VersionId: pol.Policy.DefaultVersionId,
        }).promise();
        if (isFullAdminPolicy(ver.PolicyVersion.Document)) stillAdmin = true;
        if (p.PolicyName === "PowerUserAccess") hasPowerUser = true;
      }
    }

    if (stillAdmin) return setValidation(issue, "fail", "Identity still has admin access");
    if (downgrade && !hasPowerUser)
      return setValidation(issue, "fail", "Admin removed but PowerUserAccess not attached");

    return setValidation(issue, "pass", downgrade
      ? "Admin removed and downgraded to PowerUserAccess"
      : "Admin removed successfully");
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate IAM Access Key remediation
 */
async function validateOldAccessKey(issueId, deleteKey = false) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const keys = await iam.listAccessKeys({ UserName: issue.metadata.user }).promise();
    const key = keys.AccessKeyMetadata.find((k) => k.AccessKeyId === issue.resourceId);

    if (!key) return setValidation(issue, deleteKey ? "pass" : "fail", "Access key not found (assumed deleted)");
    if (key.Status === "Inactive") return setValidation(issue, "pass", `Access key ${issue.resourceId} is inactive`);
    return setValidation(issue, "fail", `Access key ${issue.resourceId} is still active`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate Root account usage
 */
async function validateRootAccountUsage(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const summary = await iam.getAccountSummary().promise();
    const keys = summary.SummaryMap?.AccountAccessKeysPresent || 0;
    const mfa = summary.SummaryMap?.AccountMFAEnabled || 0;

    return keys === 0 && mfa === 1
      ? setValidation(issue, "pass", "Root secured (no keys, MFA enabled)")
      : setValidation(issue, "fail", `Root misconfigured (keys: ${keys}, MFA: ${mfa})`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate RDS
 */
async function validateRdsPublicAccess(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const db = (await rds.describeDBInstances({ DBInstanceIdentifier: issue.resourceId }).promise()).DBInstances[0];
    return db.PubliclyAccessible
      ? setValidation(issue, "fail", `RDS ${issue.resourceId} is still public`)
      : setValidation(issue, "pass", `RDS ${issue.resourceId} is private`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

async function validateRdsEncryption(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const db = (await rds.describeDBInstances({ DBInstanceIdentifier: issue.resourceId }).promise()).DBInstances[0];
    return db.StorageEncrypted
      ? setValidation(issue, "pass", `RDS ${issue.resourceId} is encrypted`)
      : setValidation(issue, "fail", `RDS ${issue.resourceId} is unencrypted`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate EBS
 */
async function validateEbsEncryption(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const vol = (await ec2.describeVolumes({ VolumeIds: [issue.resourceId] }).promise()).Volumes[0];
    return vol.Encrypted
      ? setValidation(issue, "pass", `EBS ${issue.resourceId} is encrypted`)
      : setValidation(issue, "fail", `EBS ${issue.resourceId} is unencrypted`);
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

/**
 * Validate S3 encryption
 */
async function validateS3Encryption(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const enc = await s3.getBucketEncryption({ Bucket: issue.resourceId }).promise();
    const hasEnc = enc.ServerSideEncryptionConfiguration.Rules.some(
      (r) => r.ApplyServerSideEncryptionByDefault?.SSEAlgorithm
    );
    return hasEnc
      ? setValidation(issue, "pass", `S3 bucket ${issue.resourceId} has default encryption`)
      : setValidation(issue, "fail", `S3 bucket ${issue.resourceId} is unencrypted`);
  } catch (e) {
    return setValidation(issue, "error", `Failed to validate encryption: ${e.message}`);
  }
}

/**
 * Validate IAM password policy
 */
async function validateIamPasswordPolicy(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    const p = (await iam.getAccountPasswordPolicy().promise()).PasswordPolicy;
    const strong = p.MinimumPasswordLength >= 14 && p.RequireSymbols && p.RequireNumbers &&
      p.RequireUppercaseCharacters && p.RequireLowercaseCharacters &&
      p.PasswordReusePrevention >= 24 && p.MaxPasswordAge <= 90;

    return strong
      ? setValidation(issue, "pass", "Strong IAM password policy enforced")
      : setValidation(issue, "fail", "Password policy still weak");
  } catch (e) {
    return setValidation(issue, "error", e.message);
  }
}

module.exports = {
  validateBucket,
  validateSecurityGroup,
  validateIamUserMfa,
  validateCloudTrail,
  validateIamAdmin,
  validateOldAccessKey,
  validateRootAccountUsage,
  validateRdsPublicAccess,
  validateRdsEncryption,
  validateEbsEncryption,
  validateS3Encryption,
  validateIamPasswordPolicy,
};
