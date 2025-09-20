// services/remediator.js
const AWS = require("aws-sdk");
const ScanResult = require("../models/ScanResult");

const s3 = new AWS.S3();
const ec2 = new AWS.EC2();
const iam = new AWS.IAM();
const rds = new AWS.RDS();
const cloudtrail = new AWS.CloudTrail();

/**
 * Helper → Update issue in DB safely
 */
async function updateIssue(issue, status, details, metadata = {}) {
  issue.status = status;
  issue.remediation = { status, details, metadata };
  issue.updatedAt = new Date();
  await issue.save();
  return issue.toObject();
}

/**
 * CloudTrail bucket policy helper
 */
async function addCloudTrailBucketPolicy(bucketName) {
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "AWSCloudTrailAclCheck",
        Effect: "Allow",
        Principal: { Service: "cloudtrail.amazonaws.com" },
        Action: "s3:GetBucketAcl",
        Resource: `arn:aws:s3:::${bucketName}`
      },
      {
        Sid: "AWSCloudTrailWrite",
        Effect: "Allow",
        Principal: { Service: "cloudtrail.amazonaws.com" },
        Action: "s3:PutObject",
        Resource: `arn:aws:s3:::${bucketName}/*`,
        Condition: {
          StringEquals: { "s3:x-amz-acl": "bucket-owner-full-control" }
        }
      }
    ]
  };

  await s3.putBucketPolicy({
    Bucket: bucketName,
    Policy: JSON.stringify(policy)
  }).promise();
}

/**
 * Fix a public S3 bucket
 */
async function remediateBucket(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  try {
    await s3.putPublicAccessBlock({
      Bucket: issue.resourceId,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        IgnorePublicAcls: true,
        BlockPublicPolicy: true,
        RestrictPublicBuckets: true,
      },
    }).promise();

    await s3.putBucketAcl({ Bucket: issue.resourceId, ACL: "private" }).promise();

    return updateIssue(issue, "fixed", `Bucket ${issue.resourceId} locked down (ACL private + PAB enabled)`);
  } catch (e) {
    return updateIssue(issue, "error", e.message);
  }
}

/**
 * Fix open Security Group
 */
async function remediateSecurityGroup(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue || issue.resourceType !== "SecurityGroup")
    throw new Error("Not a Security Group issue");

  const { protocol = "-1", fromPort = -1, toPort = -1 } = issue.metadata || {};

  try {
    await ec2.revokeSecurityGroupIngress({
      GroupId: issue.resourceId,
      IpPermissions: [{
        IpProtocol: protocol,
        FromPort: fromPort === -1 ? undefined : fromPort,
        ToPort: toPort === -1 ? undefined : toPort,
        IpRanges: [{ CidrIp: "0.0.0.0/0" }],
      }],
    }).promise();

    return updateIssue(issue, "fixed", `Removed 0.0.0.0/0 ingress rule from SG ${issue.resourceId}`);
  } catch (e) {
    return updateIssue(issue, "error", e.message);
  }
}

/**
 * IAM User without MFA → manual remediation
 */
async function remediateIamUserMfa(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue) throw new Error("Issue not found");

  return updateIssue(issue, "manual", `Enable MFA manually for user ${issue.resourceId}`);
}

/**
 * CloudTrail remediation
 */
async function remediateCloudTrail(issueId) {
  const issue = await ScanResult.findById(issueId);
  if (!issue || issue.resourceType !== "CloudTrail")
    throw new Error("Not a CloudTrail issue");

  try {
    let details = "";

    if (issue.issueId === "CLOUDTRAIL-NOT-ENABLED") {
      const bucketName = `autoshield-cloudtrail-${Date.now()}`;
      await s3.createBucket({ Bucket: bucketName }).promise();
      await addCloudTrailBucketPolicy(bucketName);

      const trailName = `AutoShieldTrail-${Date.now()}`;
      await cloudtrail.createTrail({
        Name: trailName,
        S3BucketName: bucketName,
        IsMultiRegionTrail: true,
        IncludeGlobalServiceEvents: true,
      }).promise();

      await cloudtrail.startLogging({ Name: trailName }).promise();

      await cloudtrail.putEventSelectors({
        TrailName: trailName,
        EventSelectors: [{
          ReadWriteType: "All",
          IncludeManagementEvents: true,
          DataResources: [
            { Type: "AWS::S3::Object", Values: ["arn:aws:s3:::"] },
            { Type: "AWS::Lambda::Function", Values: ["arn:aws:lambda"] },
          ],
        }],
      }).promise();

      details = `Created new CloudTrail ${trailName} with secure defaults`;
    } else {
      const trails = await cloudtrail.describeTrails().promise();
      const trail = trails.trailList.find(t => t.Name === issue.resourceId);
      if (!trail) throw new Error("Trail not found");

      if (issue.issueId.includes("NOT-LOGGING")) {
        await cloudtrail.startLogging({ Name: trail.Name }).promise();
        details += "Enabled logging. ";
      }

      if (issue.issueId.includes("NOT-MULTIREGION")) {
        await cloudtrail.updateTrail({
          Name: trail.Name,
          IsMultiRegionTrail: true,
          IncludeGlobalServiceEvents: true,
        }).promise();
        details += "Enabled multi-region. ";
      }

      if (issue.issueId.includes("NO-DATAEVENTS")) {
        await cloudtrail.putEventSelectors({
          TrailName: trail.Name,
          EventSelectors: [{
            ReadWriteType: "All",
            IncludeManagementEvents: true,
            DataResources: [
              { Type: "AWS::S3::Object", Values: ["arn:aws:s3:::"] },
              { Type: "AWS::Lambda::Function", Values: ["arn:aws:lambda"] },
            ],
          }],
        }).promise();
        details += "Enabled S3/Lambda data events. ";
      }
    }

    return updateIssue(issue, "fixed", details || "CloudTrail remediated");
  } catch (e) {
    return updateIssue(issue, "error", `CloudTrail remediation error: ${e.message}`);
  }
}

// (The rest of your existing functions remain unchanged...)
async function remediateIamAdmin(issueId, downgrade = false) { /* unchanged */ }
async function remediateOldAccessKey(issueId, deleteKey = false) { /* unchanged */ }
async function remediateRootAccountUsage(issueId) { /* unchanged */ }
async function remediateRdsPublicAccess(issueId) { /* unchanged */ }
async function remediateRdsEncryption(issueId) { /* unchanged */ }
async function remediateEbsEncryption(issueId) { /* unchanged */ }
async function remediateS3Encryption(issueId) { /* unchanged */ }
async function remediateIamPasswordPolicy(issueId) { /* unchanged */ }

module.exports = {
  remediateBucket,
  remediateSecurityGroup,
  remediateIamUserMfa,
  remediateCloudTrail,
  remediateIamAdmin,
  remediateOldAccessKey,
  remediateRootAccountUsage,
  remediateRdsPublicAccess,
  remediateRdsEncryption,
  remediateEbsEncryption,
  remediateS3Encryption,
  remediateIamPasswordPolicy,
};
