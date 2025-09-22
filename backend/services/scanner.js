// services/scanner.js
const AWS = require("aws-sdk");
const ScanResult = require("../models/ScanResult");

const s3 = new AWS.S3();
const ec2 = new AWS.EC2();
const iam = new AWS.IAM();
const rds = new AWS.RDS();
const cloudtrail = new AWS.CloudTrail();

/**
 * 🔹 Helper → Save or update an issue to prevent duplicates
 */
async function saveOrUpdateIssue(issueData) {
  const existing = await ScanResult.findOne({ issueId: issueData.issueId });

  if (existing) {
    existing.description = issueData.description;
    existing.severity = issueData.severity;
    existing.status = "unresolved"; // reset when re-detected
    existing.metadata = issueData.metadata || existing.metadata;
    existing.updatedAt = new Date();
    await existing.save();
    return existing.toObject();
  } else {
    const issue = new ScanResult(issueData);
    const saved = await issue.save();
    return saved.toObject();
  }
}

/**
 * 🔹 Scan public S3 buckets
 */
async function scanPublicBuckets() {
  const res = await s3.listBuckets().promise();
  const results = [];

  for (const b of res.Buckets) {
    try {
      const pab = await s3
        .getPublicAccessBlock({ Bucket: b.Name })
        .promise()
        .catch(() => null);

      const pabOn =
        pab &&
        pab.PublicAccessBlockConfiguration &&
        pab.PublicAccessBlockConfiguration.BlockPublicAcls &&
        pab.PublicAccessBlockConfiguration.BlockPublicPolicy &&
        pab.PublicAccessBlockConfiguration.IgnorePublicAcls &&
        pab.PublicAccessBlockConfiguration.RestrictPublicBuckets;

      if (pabOn) continue;

      const status = await s3
        .getBucketPolicyStatus({ Bucket: b.Name })
        .promise()
        .catch(() => null);

      if (status?.PolicyStatus?.IsPublic) {
        results.push(
          await saveOrUpdateIssue({
            issueId: `S3-${b.Name}`,
            resourceType: "S3",
            resourceId: b.Name,
            description: `Bucket ${b.Name} is publicly accessible`,
            severity: "high",
            status: "unresolved",
          })
        );
      }
    } catch (e) {
      console.warn(`Scan failed for bucket ${b.Name}: ${e.message}`);
    }
  }
  return results;
}

/**
 * 🔹 Scan open Security Groups
 */
async function scanOpenSecurityGroups() {
  const res = await ec2.describeSecurityGroups().promise();
  const results = [];

  for (const sg of res.SecurityGroups) {
    for (const perm of sg.IpPermissions) {
      for (const range of perm.IpRanges) {
        if (range.CidrIp === "0.0.0.0/0") {
          results.push(
            await saveOrUpdateIssue({
              issueId: `SG-${sg.GroupId}-${perm.IpProtocol}-${perm.FromPort || -1}`,
              resourceType: "SecurityGroup",
              resourceId: sg.GroupId,
              description: `SG ${sg.GroupId} allows ${perm.IpProtocol} from 0.0.0.0/0`,
              severity: "critical",
              status: "unresolved",
              metadata: {
                protocol: perm.IpProtocol,
                fromPort: perm.FromPort ?? -1,
                toPort: perm.ToPort ?? -1,
              },
            })
          );
        }
      }
    }
  }
  return results;
}

/**
 * 🔹 Scan IAM users without MFA
 */
async function scanIamUsersWithoutMfa() {
  const res = await iam.listUsers().promise();
  const results = [];

  for (const user of res.Users) {
    const mfa = await iam.listMFADevices({ UserName: user.UserName }).promise();
    if (mfa.MFADevices.length === 0) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `IAM-MFA-${user.UserName}`,
          resourceType: "IAM",
          resourceId: user.UserName,
          description: `IAM user ${user.UserName} has no MFA enabled`,
          severity: "medium",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan CloudTrail misconfigs
 */
async function scanCloudTrail() {
  const res = await cloudtrail.describeTrails().promise();
  const results = [];

  if (!res.trailList || res.trailList.length === 0) {
    results.push(
      await saveOrUpdateIssue({
        issueId: "CLOUDTRAIL-NOT-ENABLED",
        resourceType: "CloudTrail",
        resourceId: "none",
        description: "No CloudTrail configured",
        severity: "high",
        status: "unresolved",
      })
    );
    return results;
  }

  for (const trail of res.trailList) {
    const status = await cloudtrail.getTrailStatus({ Name: trail.Name }).promise();
    const selectors = await cloudtrail.getEventSelectors({ TrailName: trail.Name }).promise();

    if (!status.IsLogging) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `CLOUDTRAIL-NOT-LOGGING-${trail.Name}`,
          resourceType: "CloudTrail",
          resourceId: trail.Name,
          description: `Trail ${trail.Name} is not logging`,
          severity: "high",
          status: "unresolved",
        })
      );
    }

    if (!trail.IsMultiRegionTrail) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `CLOUDTRAIL-NOT-MULTIREGION-${trail.Name}`,
          resourceType: "CloudTrail",
          resourceId: trail.Name,
          description: `Trail ${trail.Name} is not multi-region`,
          severity: "medium",
          status: "unresolved",
        })
      );
    }

    const hasDataEvents = selectors.EventSelectors.some(
      (s) =>
        (s.DataResources || []).some(
          (r) => r.Type === "AWS::S3::Object" || r.Type === "AWS::Lambda::Function"
        )
    );
    if (!hasDataEvents) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `CLOUDTRAIL-NO-DATAEVENTS-${trail.Name}`,
          resourceType: "CloudTrail",
          resourceId: trail.Name,
          description: `Trail ${trail.Name} does not log S3/Lambda data events`,
          severity: "medium",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan IAM users/roles with admin access
 */
async function scanIamAdmins() {
  const res = await iam.listUsers().promise();
  const results = [];

  for (const user of res.Users) {
    const attached = await iam.listAttachedUserPolicies({ UserName: user.UserName }).promise();
    for (const p of attached.AttachedPolicies) {
      if (p.PolicyName === "AdministratorAccess") {
        results.push(
          await saveOrUpdateIssue({
            issueId: `IAM-ADMIN-USER-${user.UserName}`,
            resourceType: "IAM-User",
            resourceId: user.UserName,
            description: `IAM user ${user.UserName} has full admin access (direct managed policy ${p.PolicyName})`,
            severity: "critical",
            status: "unresolved",
            metadata: { source: `direct managed policy ${p.PolicyName}` },
          })
        );
      }
    }
  }

  const roles = await iam.listRoles().promise();
  for (const role of roles.Roles) {
    const attached = await iam.listAttachedRolePolicies({ RoleName: role.RoleName }).promise();
    for (const p of attached.AttachedPolicies) {
      if (p.PolicyName === "AdministratorAccess" || p.PolicyName.includes("FullAccess")) {
        results.push(
          await saveOrUpdateIssue({
            issueId: `IAM-ADMIN-ROLE-${role.RoleName}`,
            resourceType: "IAM-Role",
            resourceId: role.RoleName,
            description: `IAM role ${role.RoleName} has full admin access (attached managed policy ${p.PolicyName})`,
            severity: "critical",
            status: "unresolved",
            metadata: { source: `attached managed policy ${p.PolicyName}` },
          })
        );
      }
    }
  }
  return results;
}

/**
 * 🔹 Scan old IAM access keys
 */
async function scanOldAccessKeys(maxAgeDays = 90) {
  const res = await iam.listUsers().promise();
  const results = [];
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;

  for (const user of res.Users) {
    const keys = await iam.listAccessKeys({ UserName: user.UserName }).promise();
    for (const key of keys.AccessKeyMetadata) {
      if (new Date(key.CreateDate).getTime() < cutoff) {
        results.push(
          await saveOrUpdateIssue({
            issueId: `IAM-ACCESSKEY-${key.AccessKeyId}`,
            resourceType: "IAM-AccessKey",
            resourceId: key.AccessKeyId,
            description: `Access key ${key.AccessKeyId} for user ${user.UserName} is older than ${maxAgeDays} days`,
            severity: "medium",
            status: "unresolved",
            metadata: { user: user.UserName },
          })
        );
      }
    }
  }
  return results;
}

/**
 * 🔹 Scan root account usage
 */
async function scanRootAccountUsage() {
  const res = await iam.getAccountSummary().promise();
  const results = [];

  if (res.SummaryMap?.AccountAccessKeysPresent > 0 || res.SummaryMap?.AccountMFAEnabled === 0) {
    results.push(
      await saveOrUpdateIssue({
        issueId: "IAM-ROOT-USAGE",
        resourceType: "IAM",
        resourceId: "root",
        description: "Root account has access keys or MFA not enabled",
        severity: "critical",
        status: "unresolved",
      })
    );
  }
  return results;
}

/**
 * 🔹 Scan RDS public access
 */
async function scanRdsPublicAccess() {
  const res = await rds.describeDBInstances().promise();
  const results = [];

  for (const db of res.DBInstances) {
    if (db.PubliclyAccessible) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `RDS-PUBLIC-${db.DBInstanceIdentifier}`,
          resourceType: "RDS",
          resourceId: db.DBInstanceIdentifier,
          description: `RDS instance ${db.DBInstanceIdentifier} is publicly accessible`,
          severity: "high",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan RDS without encryption
 */
async function scanRdsEncryption() {
  const res = await rds.describeDBInstances().promise();
  const results = [];

  for (const db of res.DBInstances) {
    if (!db.StorageEncrypted) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `RDS-UNENCRYPTED-${db.DBInstanceIdentifier}`,
          resourceType: "RDS",
          resourceId: db.DBInstanceIdentifier,
          description: `RDS instance ${db.DBInstanceIdentifier} is unencrypted`,
          severity: "high",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan unencrypted EBS volumes
 */
async function scanEbsEncryption() {
  const res = await ec2.describeVolumes().promise();
  const results = [];

  for (const vol of res.Volumes) {
    if (!vol.Encrypted) {
      results.push(
        await saveOrUpdateIssue({
          issueId: `EBS-UNENCRYPTED-${vol.VolumeId}`,
          resourceType: "EBS",
          resourceId: vol.VolumeId,
          description: `EBS volume ${vol.VolumeId} is unencrypted`,
          severity: "high",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan S3 without default encryption
 */
async function scanS3Encryption() {
  const res = await s3.listBuckets().promise();
  const results = [];

  for (const b of res.Buckets) {
    try {
      await s3.getBucketEncryption({ Bucket: b.Name }).promise();
    } catch {
      results.push(
        await saveOrUpdateIssue({
          issueId: `S3-UNENCRYPTED-${b.Name}`,
          resourceType: "S3",
          resourceId: b.Name,
          description: `Bucket ${b.Name} has no default encryption`,
          severity: "high",
          status: "unresolved",
        })
      );
    }
  }
  return results;
}

/**
 * 🔹 Scan weak IAM password policy
 */
async function scanIamPasswordPolicy() {
  const results = [];
  try {
    const policy = await iam.getAccountPasswordPolicy().promise();
    const p = policy.PasswordPolicy;
    const strong =
      p.MinimumPasswordLength >= 14 &&
      p.RequireSymbols &&
      p.RequireNumbers &&
      p.RequireUppercaseCharacters &&
      p.RequireLowercaseCharacters &&
      p.PasswordReusePrevention >= 24 &&
      p.MaxPasswordAge <= 90;

    if (!strong) {
      results.push(
        await saveOrUpdateIssue({
          issueId: "IAM-WEAK-PASSWORD-POLICY",
          resourceType: "IAM",
          resourceId: "account",
          description: "IAM account password policy is weak",
          severity: "medium",
          status: "unresolved",
        })
      );
    }
  } catch {
    results.push(
      await saveOrUpdateIssue({
        issueId: "IAM-NO-PASSWORD-POLICY",
        resourceType: "IAM",
        resourceId: "account",
        description: "No IAM password policy configured",
        severity: "medium",
        status: "unresolved",
      })
    );
  }
  return results;
}

module.exports = {
  scanPublicBuckets,
  scanOpenSecurityGroups,
  scanIamUsersWithoutMfa,
  scanCloudTrail,
  scanIamAdmins,
  scanOldAccessKeys,
  scanRootAccountUsage,
  scanRdsPublicAccess,
  scanRdsEncryption,
  scanEbsEncryption,
  scanS3Encryption,
  scanIamPasswordPolicy,
};
