"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// aws-services-server.ts
const express_1 = __importDefault(require("express"));
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
const client_s3_1 = require("@aws-sdk/client-s3");
const client_ec2_1 = require("@aws-sdk/client-ec2");
const npm_1 = require("npm");
const client_lambda_1 = require("@aws-sdk/client-lambda");
const client_cloudwatch_1 = require("@aws-sdk/client-cloudwatch");
const client_ses_1 = require("@aws-sdk/client-ses");
const client_sns_1 = require("@aws-sdk/client-sns");
// ------------------ INIT ------------------
dotenv_1.default.config();
const app = (0, express_1.default)();
app.use(express_1.default.json());
console.log("AWS Services API - ENV check =>", {
    AWS_REGION: process.env.AWS_DEFAULT_REGION ? "SET" : "NOT SET",
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ? "SET" : "NOT SET",
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ? "SET" : "NOT SET",
});
// Initialize AWS clients
const region = process.env.AWS_DEFAULT_REGION || "us-east-1";
const s3Client = new client_s3_1.S3Client({ region });
const ec2Client = new client_ec2_1.EC2Client({ region });
const rdsClient = new npm_1.RDSClient({ region });
const lambdaClient = new client_lambda_1.LambdaClient({ region });
const cloudWatchClient = new client_cloudwatch_1.CloudWatchClient({ region });
const sesClient = new client_ses_1.SESClient({ region });
const snsClient = new client_sns_1.SNSClient({ region });
// ------------------ SCHEMAS ------------------
// Email verification schema
const VerifyEmailSchema = zod_1.z.object({
    email: zod_1.z.string().email("Valid email address is required"),
});
const BucketSchema = zod_1.z.object({
    bucketName: zod_1.z.string().min(1, "Bucket name is required"),
});
const S3ObjectSchema = zod_1.z.object({
    bucketName: zod_1.z.string().min(1, "Bucket name is required"),
    key: zod_1.z.string().min(1, "Object key is required"),
});
const EC2InstanceSchema = zod_1.z.object({
    instanceId: zod_1.z.string().min(1, "Instance ID is required"),
});
const RDSInstanceSchema = zod_1.z.object({
    dbInstanceIdentifier: zod_1.z.string().min(1, "DB Instance identifier is required"),
});
const LambdaFunctionSchema = zod_1.z.object({
    functionName: zod_1.z.string().min(1, "Function name is required"),
});
const EmailSchema = zod_1.z.object({
    to: zod_1.z.array(zod_1.z.string().email()),
    subject: zod_1.z.string().min(1),
    body: zod_1.z.string().min(1),
    from: zod_1.z.string().email(),
});
const SNSTopicSchema = zod_1.z.object({
    topicArn: zod_1.z.string().min(1, "Topic ARN is required"),
});
// ------------------ S3 ROUTES ------------------
app.get("/s3/buckets", async (req, res) => {
    try {
        const result = await s3Client.send(new client_s3_1.ListBucketsCommand({}));
        const buckets = result.Buckets?.map(bucket => ({
            name: bucket.Name,
            creationDate: bucket.CreationDate,
        })) || [];
        res.json({ buckets });
    }
    catch (err) {
        console.error("Error listing S3 buckets:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/s3/buckets", async (req, res) => {
    try {
        const params = BucketSchema.safeParse(req.body);
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        await s3Client.send(new client_s3_1.CreateBucketCommand({
            Bucket: params.data.bucketName
        }));
        res.json({ created: true, bucketName: params.data.bucketName });
    }
    catch (err) {
        console.error("Error creating S3 bucket:", err);
        res.status(500).json({ error: err.message });
    }
});
app.delete("/s3/buckets/:bucketName", async (req, res) => {
    try {
        const params = BucketSchema.safeParse({ bucketName: req.params.bucketName });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        await s3Client.send(new client_s3_1.DeleteBucketCommand({
            Bucket: params.data.bucketName
        }));
        res.json({ deleted: true, bucketName: params.data.bucketName });
    }
    catch (err) {
        console.error("Error deleting S3 bucket:", err);
        res.status(500).json({ error: err.message });
    }
});
app.get("/s3/buckets/:bucketName/objects", async (req, res) => {
    try {
        const { bucketName } = req.params;
        const { prefix, maxKeys } = req.query;
        const result = await s3Client.send(new client_s3_1.ListObjectsV2Command({
            Bucket: bucketName,
            Prefix: prefix,
            MaxKeys: maxKeys ? parseInt(maxKeys) : undefined,
        }));
        const objects = result.Contents?.map(obj => ({
            key: obj.Key,
            size: obj.Size,
            lastModified: obj.LastModified,
            etag: obj.ETag,
        })) || [];
        res.json({ objects, isTruncated: result.IsTruncated });
    }
    catch (err) {
        console.error("Error listing S3 objects:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/s3/buckets/:bucketName/objects", async (req, res) => {
    try {
        const { bucketName } = req.params;
        const { key, content, contentType } = req.body;
        await s3Client.send(new client_s3_1.PutObjectCommand({
            Bucket: bucketName,
            Key: key,
            Body: content,
            ContentType: contentType || "text/plain",
        }));
        res.json({ uploaded: true, bucketName, key });
    }
    catch (err) {
        console.error("Error uploading S3 object:", err);
        res.status(500).json({ error: err.message });
    }
});
app.delete("/s3/buckets/:bucketName/objects/:key", async (req, res) => {
    try {
        const { bucketName, key } = req.params;
        await s3Client.send(new client_s3_1.DeleteObjectCommand({
            Bucket: bucketName,
            Key: key,
        }));
        res.json({ deleted: true, bucketName, key });
    }
    catch (err) {
        console.error("Error deleting S3 object:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ EC2 ROUTES ------------------
app.get("/ec2/instances", async (req, res) => {
    try {
        const result = await ec2Client.send(new client_ec2_1.DescribeInstancesCommand({}));
        const instances = result.Reservations?.flatMap(reservation => reservation.Instances?.map(instance => ({
            instanceId: instance.InstanceId,
            instanceType: instance.InstanceType,
            state: instance.State?.Name,
            launchTime: instance.LaunchTime,
            publicIpAddress: instance.PublicIpAddress,
            privateIpAddress: instance.PrivateIpAddress,
            keyName: instance.KeyName,
            tags: instance.Tags,
        })) || []) || [];
        res.json({ instances });
    }
    catch (err) {
        console.error("Error describing EC2 instances:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/ec2/instances/:instanceId/start", async (req, res) => {
    try {
        const params = EC2InstanceSchema.safeParse({ instanceId: req.params.instanceId });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await ec2Client.send(new client_ec2_1.StartInstancesCommand({
            InstanceIds: [params.data.instanceId],
        }));
        res.json({ started: true, instanceId: params.data.instanceId, result });
    }
    catch (err) {
        console.error("Error starting EC2 instance:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/ec2/instances/:instanceId/stop", async (req, res) => {
    try {
        const params = EC2InstanceSchema.safeParse({ instanceId: req.params.instanceId });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await ec2Client.send(new client_ec2_1.StopInstancesCommand({
            InstanceIds: [params.data.instanceId],
        }));
        res.json({ stopped: true, instanceId: params.data.instanceId, result });
    }
    catch (err) {
        console.error("Error stopping EC2 instance:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/ec2/instances/:instanceId/reboot", async (req, res) => {
    try {
        const params = EC2InstanceSchema.safeParse({ instanceId: req.params.instanceId });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        await ec2Client.send(new client_ec2_1.RebootInstancesCommand({
            InstanceIds: [params.data.instanceId],
        }));
        res.json({ rebooted: true, instanceId: params.data.instanceId });
    }
    catch (err) {
        console.error("Error rebooting EC2 instance:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ RDS ROUTES ------------------
app.get("/rds/instances", async (req, res) => {
    try {
        const result = await rdsClient.send(new npm_1.DescribeDBInstancesCommand({}));
        const dbInstances = result.DBInstances?.map(db => ({
            dbInstanceIdentifier: db.DBInstanceIdentifier,
            dbInstanceClass: db.DBInstanceClass,
            engine: db.Engine,
            engineVersion: db.EngineVersion,
            dbInstanceStatus: db.DBInstanceStatus,
            endpoint: db.Endpoint?.Address,
            port: db.Endpoint?.Port,
            allocatedStorage: db.AllocatedStorage,
            multiAZ: db.MultiAZ,
        })) || [];
        res.json({ dbInstances });
    }
    catch (err) {
        console.error("Error describing RDS instances:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/rds/instances/:dbInstanceIdentifier/start", async (req, res) => {
    try {
        const params = RDSInstanceSchema.safeParse({
            dbInstanceIdentifier: req.params.dbInstanceIdentifier
        });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await rdsClient.send(new npm_1.StartDBInstanceCommand({
            DBInstanceIdentifier: params.data.dbInstanceIdentifier,
        }));
        res.json({ started: true, dbInstanceIdentifier: params.data.dbInstanceIdentifier });
    }
    catch (err) {
        console.error("Error starting RDS instance:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/rds/instances/:dbInstanceIdentifier/stop", async (req, res) => {
    try {
        const params = RDSInstanceSchema.safeParse({
            dbInstanceIdentifier: req.params.dbInstanceIdentifier
        });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await rdsClient.send(new npm_1.StopDBInstanceCommand({
            DBInstanceIdentifier: params.data.dbInstanceIdentifier,
        }));
        res.json({ stopped: true, dbInstanceIdentifier: params.data.dbInstanceIdentifier });
    }
    catch (err) {
        console.error("Error stopping RDS instance:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/rds/instances/:dbInstanceIdentifier/snapshot", async (req, res) => {
    try {
        const { dbInstanceIdentifier } = req.params;
        const { snapshotIdentifier } = req.body;
        const result = await rdsClient.send(new npm_1.CreateDBSnapshotCommand({
            DBInstanceIdentifier: dbInstanceIdentifier,
            DBSnapshotIdentifier: snapshotIdentifier || `${dbInstanceIdentifier}-${Date.now()}`,
        }));
        res.json({ snapshotCreated: true, snapshot: result.DBSnapshot });
    }
    catch (err) {
        console.error("Error creating RDS snapshot:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ LAMBDA ROUTES ------------------
app.get("/lambda/functions", async (req, res) => {
    try {
        const result = await lambdaClient.send(new client_lambda_1.ListFunctionsCommand({}));
        const functions = result.Functions?.map(func => ({
            functionName: func.FunctionName,
            functionArn: func.FunctionArn,
            runtime: func.Runtime,
            handler: func.Handler,
            codeSize: func.CodeSize,
            description: func.Description,
            timeout: func.Timeout,
            memorySize: func.MemorySize,
            lastModified: func.LastModified,
        })) || [];
        res.json({ functions });
    }
    catch (err) {
        console.error("Error listing Lambda functions:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/lambda/functions/:functionName/invoke", async (req, res) => {
    try {
        const params = LambdaFunctionSchema.safeParse({
            functionName: req.params.functionName
        });
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const { payload, invocationType = "RequestResponse" } = req.body;
        const result = await lambdaClient.send(new client_lambda_1.InvokeCommand({
            FunctionName: params.data.functionName,
            InvocationType: invocationType,
            Payload: payload ? JSON.stringify(payload) : undefined,
        }));
        const response = {
            statusCode: result.StatusCode,
            executedVersion: result.ExecutedVersion,
            logResult: result.LogResult,
            payload: result.Payload ? Buffer.from(result.Payload).toString() : null,
        };
        res.json({ invoked: true, functionName: params.data.functionName, response });
    }
    catch (err) {
        console.error("Error invoking Lambda function:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ SES ROUTES ------------------
app.post("/ses/send-email", async (req, res) => {
    try {
        const params = EmailSchema.safeParse(req.body);
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await sesClient.send(new client_ses_1.SendEmailCommand({
            Source: params.data.from,
            Destination: { ToAddresses: params.data.to },
            Message: {
                Subject: { Data: params.data.subject },
                Body: { Text: { Data: params.data.body } },
            },
        }));
        res.json({ sent: true, messageId: result.MessageId });
    }
    catch (err) {
        console.error("Error sending email:", err);
        res.status(500).json({ error: err.message });
    }
});
app.get("/ses/identities", async (req, res) => {
    try {
        const result = await sesClient.send(new client_ses_1.ListIdentitiesCommand({}));
        res.json({ identities: result.Identities || [] });
    }
    catch (err) {
        console.error("Error listing SES identities:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ SNS ROUTES ------------------
app.get("/sns/topics", async (req, res) => {
    try {
        const result = await snsClient.send(new client_sns_1.ListTopicsCommand({}));
        const topics = result.Topics?.map(topic => ({
            topicArn: topic.TopicArn,
        })) || [];
        res.json({ topics });
    }
    catch (err) {
        console.error("Error listing SNS topics:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/sns/topics", async (req, res) => {
    try {
        const { name, displayName } = req.body;
        const result = await snsClient.send(new client_sns_1.CreateTopicCommand({
            Name: name,
            DisplayName: displayName,
        }));
        res.json({ created: true, topicArn: result.TopicArn });
    }
    catch (err) {
        console.error("Error creating SNS topic:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/sns/topics/:topicArn/publish", async (req, res) => {
    try {
        const { topicArn } = req.params;
        const { message, subject } = req.body;
        const result = await snsClient.send(new client_sns_1.PublishCommand({
            TopicArn: decodeURIComponent(topicArn),
            Message: message,
            Subject: subject,
        }));
        res.json({ published: true, messageId: result.MessageId });
    }
    catch (err) {
        console.error("Error publishing to SNS topic:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ CLOUDWATCH ROUTES ------------------
app.get("/cloudwatch/metrics", async (req, res) => {
    try {
        const { namespace } = req.query;
        const result = await cloudWatchClient.send(new client_cloudwatch_1.ListMetricsCommand({
            Namespace: namespace,
        }));
        res.json({ metrics: result.Metrics || [] });
    }
    catch (err) {
        console.error("Error listing CloudWatch metrics:", err);
        res.status(500).json({ error: err.message });
    }
});
app.get("/cloudwatch/alarms", async (req, res) => {
    try {
        const result = await cloudWatchClient.send(new client_cloudwatch_1.DescribeAlarmsCommand({}));
        const alarms = result.MetricAlarms?.map(alarm => ({
            alarmName: alarm.AlarmName,
            alarmDescription: alarm.AlarmDescription,
            stateValue: alarm.StateValue,
            stateReason: alarm.StateReason,
            metricName: alarm.MetricName,
            namespace: alarm.Namespace,
            threshold: alarm.Threshold,
            comparisonOperator: alarm.ComparisonOperator,
        })) || [];
        res.json({ alarms });
    }
    catch (err) {
        console.error("Error describing CloudWatch alarms:", err);
        res.status(500).json({ error: err.message });
    }
});
// Add this after your existing SES routes (after /ses/identities)
app.post("/ses/verify-email", async (req, res) => {
    try {
        const params = VerifyEmailSchema.safeParse(req.body);
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const result = await sesClient.send(new client_ses_1.VerifyEmailIdentityCommand({
            EmailAddress: params.data.email,
        }));
        res.json({
            verificationSent: true,
            email: params.data.email,
            message: "Verification email sent. Please check your inbox and click the verification link.",
            requestId: result.$metadata.requestId
        });
    }
    catch (err) {
        console.error("Error sending verification email:", err);
        res.status(500).json({ error: err.message });
    }
});
// Optional: Add an endpoint to check verification status
app.get("/ses/verification-status/:email", async (req, res) => {
    try {
        const email = req.params.email;
        // Validate email format
        const emailValidation = zod_1.z.string().email().safeParse(email);
        if (!emailValidation.success) {
            return res.status(400).json({ error: "Invalid email format" });
        }
        const result = await sesClient.send(new client_ses_1.ListIdentitiesCommand({}));
        const isVerified = result.Identities?.includes(email) || false;
        res.json({
            email: email,
            isVerified: isVerified,
            status: isVerified ? "verified" : "not_verified"
        });
    }
    catch (err) {
        console.error("Error checking verification status:", err);
        res.status(500).json({ error: err.message });
    }
});
// Optional: Bulk verify multiple emails
app.post("/ses/verify-emails-bulk", async (req, res) => {
    try {
        const { emails } = req.body;
        if (!Array.isArray(emails) || emails.length === 0) {
            return res.status(400).json({ error: "emails array is required and cannot be empty" });
        }
        // Validate all emails
        const emailValidation = zod_1.z.array(zod_1.z.string().email()).safeParse(emails);
        if (!emailValidation.success) {
            return res.status(400).json({ error: emailValidation.error.format() });
        }
        const results = [];
        for (const email of emails) {
            try {
                const result = await sesClient.send(new client_ses_1.VerifyEmailIdentityCommand({
                    EmailAddress: email,
                }));
                results.push({
                    email: email,
                    success: true,
                    requestId: result.$metadata.requestId
                });
            }
            catch (err) {
                results.push({
                    email: email,
                    success: false,
                    error: err.message
                });
            }
        }
        res.json({
            message: "Bulk verification process completed",
            results: results,
            totalEmails: emails.length,
            successful: results.filter(r => r.success).length,
            failed: results.filter(r => !r.success).length
        });
    }
    catch (err) {
        console.error("Error in bulk email verification:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ HEALTH CHECK ------------------
app.get("/health", (req, res) => {
    res.json({ status: "OK", service: "AWS Services API", timestamp: new Date().toISOString() });
});
// ------------------ SERVER ------------------
const PORT = process.env.PORT || 3007;
app.listen(PORT, () => {
    console.log(`AWS Services API running at http://localhost:${PORT}`);
    console.log("Available services: S3, EC2, RDS, Lambda, SES, SNS, CloudWatch");
});
exports.default = app;
