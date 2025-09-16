"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// server.ts - Complete IAM Management API (Port 3005)
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const dotenv_1 = __importDefault(require("dotenv"));
const client_iam_1 = require("@aws-sdk/client-iam");
const client_sts_1 = require("@aws-sdk/client-sts");
dotenv_1.default.config();
const app = (0, express_1.default)();
app.use(express_1.default.json());
// ------------------- AWS Clients -------------------
const iamClient = new client_iam_1.IAMClient({
    region: process.env.AWS_DEFAULT_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
const stsClient = new client_sts_1.STSClient({
    region: process.env.AWS_DEFAULT_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
// ------------------- Helper Functions -------------------
async function getAccountId() {
    try {
        const command = new client_sts_1.GetCallerIdentityCommand({});
        const result = await stsClient.send(command);
        return result.Account;
    }
    catch (error) {
        console.error("Error getting account ID:", error);
        return process.env.AWS_ACCOUNT_ID || 'YOUR-ACCOUNT-ID';
    }
}
// ------------------- Zod Schemas -------------------
const UsernameSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required"),
});
const RoleNameSchema = zod_1.z.object({
    roleName: zod_1.z.string().min(1, "Role name is required"),
});
const GroupNameSchema = zod_1.z.object({
    groupName: zod_1.z.string().min(1, "Group name is required"),
});
const AccessKeySchema = zod_1.z.object({
    accessKeyId: zod_1.z.string().min(1, "Access key ID is required"),
});
const InlinePolicySchema = zod_1.z.object({
    policyName: zod_1.z.string().min(1, "Policy name is required"),
    policyDocument: zod_1.z.string().min(1, "Policy document is required"),
});
const PolicyArnSchema = zod_1.z.object({
    policyArn: zod_1.z.string().startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN"),
});
const TagSchema = zod_1.z.object({
    key: zod_1.z.string().min(1, "Tag key is required"),
    value: zod_1.z.string().min(1, "Tag value is required"),
});
const TagsArraySchema = zod_1.z.array(TagSchema);
const MFADeviceSchema = zod_1.z.object({
    serialNumber: zod_1.z.string().min(1, "Serial number is required"),
    authenticationCode1: zod_1.z.string().length(6, "Authentication code must be 6 digits"),
    authenticationCode2: zod_1.z.string().length(6, "Authentication code must be 6 digits"),
});
const PasswordPolicySchema = zod_1.z.object({
    minimumPasswordLength: zod_1.z.number().min(6).max(128).optional(),
    requireSymbols: zod_1.z.boolean().optional(),
    requireNumbers: zod_1.z.boolean().optional(),
    requireUppercaseCharacters: zod_1.z.boolean().optional(),
    requireLowercaseCharacters: zod_1.z.boolean().optional(),
    allowUsersToChangePassword: zod_1.z.boolean().optional(),
    maxPasswordAge: zod_1.z.number().min(1).max(1095).optional(),
    passwordReusePrevention: zod_1.z.number().min(1).max(24).optional(),
    hardExpiry: zod_1.z.boolean().optional(),
});
const InstanceProfileSchema = zod_1.z.object({
    instanceProfileName: zod_1.z.string().min(1, "Instance profile name is required"),
    path: zod_1.z.string().optional().default("/"),
});
const UpdateTrustPolicySchema = zod_1.z.object({
    assumeRolePolicyDocument: zod_1.z.string().min(1, "Trust policy document is required"),
});
const UpdateRoleSchema = zod_1.z.object({
    description: zod_1.z.string().optional(),
    maxSessionDuration: zod_1.z.number().min(3600).max(43200).optional(),
});
const SimulatePolicySchema = zod_1.z.object({
    actionNames: zod_1.z.array(zod_1.z.string()),
    resourceArns: zod_1.z.array(zod_1.z.string()).optional(),
    contextEntries: zod_1.z.array(zod_1.z.object({
        contextKeyName: zod_1.z.string(),
        contextKeyValues: zod_1.z.array(zod_1.z.string()),
        contextKeyType: zod_1.z.enum(['string', 'stringList', 'numeric', 'numericList', 'boolean', 'booleanList', 'ip', 'ipList', 'binary', 'binaryList', 'date', 'dateList']).optional(),
    })).optional(),
});
// ================= ACCESS KEYS MANAGEMENT =================
// Create access key for user
app.post("/users/:username/access-keys", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.CreateAccessKeyCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Access key created for ${username}`,
            accessKey: response.AccessKey,
        });
    }
    catch (err) {
        console.error("Error creating access key:", err);
        if (err.name === "LimitExceededException") {
            return res.status(409).json({ error: "User already has maximum number of access keys (2)" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List access keys for user
app.get("/users/:username/access-keys", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.ListAccessKeysCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json({
            count: response.AccessKeyMetadata?.length || 0,
            accessKeys: response.AccessKeyMetadata || [],
        });
    }
    catch (err) {
        console.error("Error listing access keys:", err);
        res.status(500).json({ error: err.message });
    }
});
// Update access key status (Active/Inactive)
app.put("/users/:username/access-keys/:accessKeyId/status", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.merge(AccessKeySchema).safeParse(req.params);
        const { status } = req.body;
        if (!parsedParams.success || !['Active', 'Inactive'].includes(status)) {
            return res.status(400).json({
                error: parsedParams.error?.errors || "Status must be 'Active' or 'Inactive'"
            });
        }
        const { username, accessKeyId } = parsedParams.data;
        const command = new client_iam_1.UpdateAccessKeyCommand({
            UserName: username,
            AccessKeyId: accessKeyId,
            Status: status,
        });
        await iamClient.send(command);
        res.json({
            message: `Access key ${accessKeyId} status updated to ${status}`,
        });
    }
    catch (err) {
        console.error("Error updating access key status:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete access key
app.delete("/users/:username/access-keys/:accessKeyId", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.merge(AccessKeySchema).safeParse(req.params);
        if (!parsedParams.success) {
            return res.status(400).json({ error: parsedParams.error.errors });
        }
        const { username, accessKeyId } = parsedParams.data;
        const command = new client_iam_1.DeleteAccessKeyCommand({
            UserName: username,
            AccessKeyId: accessKeyId,
        });
        await iamClient.send(command);
        res.json({
            message: `Access key ${accessKeyId} deleted successfully`,
        });
    }
    catch (err) {
        console.error("Error deleting access key:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= INLINE POLICIES - USERS =================
// List user inline policies
app.get("/users/:username/policies/inline", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.ListUserPoliciesCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json({
            count: response.PolicyNames?.length || 0,
            policyNames: response.PolicyNames || [],
        });
    }
    catch (err) {
        console.error("Error listing user inline policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get user inline policy
app.get("/users/:username/policies/inline/:policyName", async (req, res) => {
    try {
        const { username, policyName } = req.params;
        const command = new client_iam_1.GetUserPolicyCommand({
            UserName: username,
            PolicyName: policyName,
        });
        const response = await iamClient.send(command);
        res.json({
            policyName: response.PolicyName,
            policyDocument: JSON.parse(decodeURIComponent(response.PolicyDocument)),
        });
    }
    catch (err) {
        console.error("Error getting user inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Create/Update user inline policy
app.put("/users/:username/policies/inline/:policyName", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ policyDocument: zod_1.z.string() }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { policyName } = req.params;
        const { policyDocument } = parsedBody.data;
        const command = new client_iam_1.PutUserPolicyCommand({
            UserName: username,
            PolicyName: policyName,
            PolicyDocument: policyDocument,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} created/updated for user ${username}`,
        });
    }
    catch (err) {
        console.error("Error creating/updating user inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete user inline policy
app.delete("/users/:username/policies/inline/:policyName", async (req, res) => {
    try {
        const { username, policyName } = req.params;
        const command = new client_iam_1.DeleteUserPolicyCommand({
            UserName: username,
            PolicyName: policyName,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} deleted from user ${username}`,
        });
    }
    catch (err) {
        console.error("Error deleting user inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= INLINE POLICIES - ROLES =================
// List role inline policies
app.get("/roles/:roleName/policies/inline", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.ListRolePoliciesCommand({ RoleName: roleName });
        const response = await iamClient.send(command);
        res.json({
            count: response.PolicyNames?.length || 0,
            policyNames: response.PolicyNames || [],
        });
    }
    catch (err) {
        console.error("Error listing role inline policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get role inline policy
app.get("/roles/:roleName/policies/inline/:policyName", async (req, res) => {
    try {
        const { roleName, policyName } = req.params;
        const command = new client_iam_1.GetRolePolicyCommand({
            RoleName: roleName,
            PolicyName: policyName,
        });
        const response = await iamClient.send(command);
        res.json({
            policyName: response.PolicyName,
            policyDocument: JSON.parse(decodeURIComponent(response.PolicyDocument)),
        });
    }
    catch (err) {
        console.error("Error getting role inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Create/Update role inline policy
app.put("/roles/:roleName/policies/inline/:policyName", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ policyDocument: zod_1.z.string() }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { policyName } = req.params;
        const { policyDocument } = parsedBody.data;
        const command = new client_iam_1.PutRolePolicyCommand({
            RoleName: roleName,
            PolicyName: policyName,
            PolicyDocument: policyDocument,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} created/updated for role ${roleName}`,
        });
    }
    catch (err) {
        console.error("Error creating/updating role inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete role inline policy
app.delete("/roles/:roleName/policies/inline/:policyName", async (req, res) => {
    try {
        const { roleName, policyName } = req.params;
        const command = new client_iam_1.DeleteRolePolicyCommand({
            RoleName: roleName,
            PolicyName: policyName,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} deleted from role ${roleName}`,
        });
    }
    catch (err) {
        console.error("Error deleting role inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= INLINE POLICIES - GROUPS =================
// List group inline policies
app.get("/groups/:groupName/policies/inline", async (req, res) => {
    try {
        const parsed = GroupNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName } = parsed.data;
        const command = new client_iam_1.ListGroupPoliciesCommand({ GroupName: groupName });
        const response = await iamClient.send(command);
        res.json({
            count: response.PolicyNames?.length || 0,
            policyNames: response.PolicyNames || [],
        });
    }
    catch (err) {
        console.error("Error listing group inline policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get group inline policy
app.get("/groups/:groupName/policies/inline/:policyName", async (req, res) => {
    try {
        const { groupName, policyName } = req.params;
        const command = new client_iam_1.GetGroupPolicyCommand({
            GroupName: groupName,
            PolicyName: policyName,
        });
        const response = await iamClient.send(command);
        res.json({
            policyName: response.PolicyName,
            policyDocument: JSON.parse(decodeURIComponent(response.PolicyDocument)),
        });
    }
    catch (err) {
        console.error("Error getting group inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Create/Update group inline policy
app.put("/groups/:groupName/policies/inline/:policyName", async (req, res) => {
    try {
        const parsedParams = GroupNameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ policyDocument: zod_1.z.string() }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { groupName } = parsedParams.data;
        const { policyName } = req.params;
        const { policyDocument } = parsedBody.data;
        const command = new client_iam_1.PutGroupPolicyCommand({
            GroupName: groupName,
            PolicyName: policyName,
            PolicyDocument: policyDocument,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} created/updated for group ${groupName}`,
        });
    }
    catch (err) {
        console.error("Error creating/updating group inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete group inline policy
app.delete("/groups/:groupName/policies/inline/:policyName", async (req, res) => {
    try {
        const { groupName, policyName } = req.params;
        const command = new client_iam_1.DeleteGroupPolicyCommand({
            GroupName: groupName,
            PolicyName: policyName,
        });
        await iamClient.send(command);
        res.json({
            message: `Inline policy ${policyName} deleted from group ${groupName}`,
        });
    }
    catch (err) {
        console.error("Error deleting group inline policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= POLICY VERSIONS & DOCUMENTS =================
// List policy versions
app.get("/policies/:policyArn/versions", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.ListPolicyVersionsCommand({ PolicyArn: policyArn });
        const response = await iamClient.send(command);
        res.json({
            count: response.Versions?.length || 0,
            versions: response.Versions || [],
        });
    }
    catch (err) {
        console.error("Error listing policy versions:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get specific policy version document
app.get("/policies/:policyArn/versions/:versionId", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const { versionId } = req.params;
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.GetPolicyVersionCommand({
            PolicyArn: policyArn,
            VersionId: versionId,
        });
        const response = await iamClient.send(command);
        res.json({
            version: response.PolicyVersion,
            policyDocument: JSON.parse(decodeURIComponent(response.PolicyVersion?.Document)),
        });
    }
    catch (err) {
        console.error("Error getting policy version:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get current policy document
app.get("/policies/:policyArn/document", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        // First get the policy to find the default version
        const policyCommand = new client_iam_1.GetPolicyCommand({ PolicyArn: policyArn });
        const policyResponse = await iamClient.send(policyCommand);
        const defaultVersion = policyResponse.Policy?.DefaultVersionId;
        // Then get the document for the default version
        const versionCommand = new client_iam_1.GetPolicyVersionCommand({
            PolicyArn: policyArn,
            VersionId: defaultVersion,
        });
        const versionResponse = await iamClient.send(versionCommand);
        res.json({
            policyArn,
            defaultVersionId: defaultVersion,
            policyDocument: JSON.parse(decodeURIComponent(versionResponse.PolicyVersion?.Document)),
        });
    }
    catch (err) {
        console.error("Error getting policy document:", err);
        res.status(500).json({ error: err.message });
    }
});
// Create new policy version
app.post("/policies/:policyArn/versions", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const { policyDocument, setAsDefault } = req.body;
        if (!policyArn.startsWith("arn:aws:iam::") || !policyDocument) {
            return res.status(400).json({ error: "Valid policy ARN and document required" });
        }
        const command = new client_iam_1.CreatePolicyVersionCommand({
            PolicyArn: policyArn,
            PolicyDocument: policyDocument,
            SetAsDefault: setAsDefault || false,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `New policy version created`,
            version: response.PolicyVersion,
        });
    }
    catch (err) {
        console.error("Error creating policy version:", err);
        res.status(500).json({ error: err.message });
    }
});
// Set default policy version
app.put("/policies/:policyArn/default-version", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const { versionId } = req.body;
        if (!policyArn.startsWith("arn:aws:iam::") || !versionId) {
            return res.status(400).json({ error: "Valid policy ARN and version ID required" });
        }
        const command = new client_iam_1.SetDefaultPolicyVersionCommand({
            PolicyArn: policyArn,
            VersionId: versionId,
        });
        await iamClient.send(command);
        res.json({
            message: `Version ${versionId} set as default`,
        });
    }
    catch (err) {
        console.error("Error setting default policy version:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete policy version
app.delete("/policies/:policyArn/versions/:versionId", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const { versionId } = req.params;
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.DeletePolicyVersionCommand({
            PolicyArn: policyArn,
            VersionId: versionId,
        });
        await iamClient.send(command);
        res.json({
            message: `Policy version ${versionId} deleted`,
        });
    }
    catch (err) {
        console.error("Error deleting policy version:", err);
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({ error: "Cannot delete default version" });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= TRUST POLICY UPDATES =================
// Update trust policy for a role
app.put("/roles/:roleName/trust-policy", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = UpdateTrustPolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { assumeRolePolicyDocument } = parsedBody.data;
        const command = new client_iam_1.UpdateAssumeRolePolicyCommand({
            RoleName: roleName,
            PolicyDocument: assumeRolePolicyDocument,
        });
        await iamClient.send(command);
        res.json({
            message: `Trust policy updated for role ${roleName}`,
        });
    }
    catch (err) {
        console.error("Error updating trust policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        if (err.name === "MalformedPolicyDocumentException") {
            return res.status(400).json({
                error: "Invalid trust policy document format"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Update role properties (description, max session duration)
app.put("/roles/:roleName", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = UpdateRoleSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { description, maxSessionDuration } = parsedBody.data;
        const command = new client_iam_1.UpdateRoleCommand({
            RoleName: roleName,
            Description: description,
            MaxSessionDuration: maxSessionDuration,
        });
        await iamClient.send(command);
        res.json({
            message: `Role ${roleName} updated successfully`,
        });
    }
    catch (err) {
        console.error("Error updating role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Get current trust policy
app.get("/roles/:roleName/trust-policy", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.GetRoleCommand({ RoleName: roleName });
        const response = await iamClient.send(command);
        if (!response.Role?.AssumeRolePolicyDocument) {
            return res.status(404).json({ error: "Trust policy not found" });
        }
        const trustPolicy = decodeURIComponent(response.Role.AssumeRolePolicyDocument);
        res.json({
            roleName: roleName,
            trustPolicy: JSON.parse(trustPolicy),
            rawTrustPolicy: trustPolicy,
        });
    }
    catch (err) {
        console.error("Error fetching trust policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= TAGS MANAGEMENT =================
// Tag user
app.post("/users/:username/tags", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ tags: TagsArraySchema }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { tags } = parsedBody.data;
        const command = new client_iam_1.TagUserCommand({
            UserName: username,
            Tags: tags.map(tag => ({ Key: tag.key, Value: tag.value })),
        });
        await iamClient.send(command);
        res.json({
            message: `Tags added to user ${username}`,
            tagsAdded: tags,
        });
    }
    catch (err) {
        console.error("Error tagging user:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List user tags
app.get("/users/:username/tags", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.ListUserTagsCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json({
            count: response.Tags?.length || 0,
            tags: response.Tags || [],
        });
    }
    catch (err) {
        console.error("Error listing user tags:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Untag user
app.delete("/users/:username/tags", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ tagKeys: zod_1.z.array(zod_1.z.string()) }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { tagKeys } = parsedBody.data;
        const command = new client_iam_1.UntagUserCommand({
            UserName: username,
            TagKeys: tagKeys,
        });
        await iamClient.send(command);
        res.json({
            message: `Tags removed from user ${username}`,
            tagsRemoved: tagKeys,
        });
    }
    catch (err) {
        console.error("Error untagging user:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Tag role
app.post("/roles/:roleName/tags", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ tags: TagsArraySchema }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { tags } = parsedBody.data;
        const command = new client_iam_1.TagRoleCommand({
            RoleName: roleName,
            Tags: tags.map(tag => ({ Key: tag.key, Value: tag.value })),
        });
        await iamClient.send(command);
        res.json({
            message: `Tags added to role ${roleName}`,
            tagsAdded: tags,
        });
    }
    catch (err) {
        console.error("Error tagging role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List role tags
app.get("/roles/:roleName/tags", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.ListRoleTagsCommand({ RoleName: roleName });
        const response = await iamClient.send(command);
        res.json({
            count: response.Tags?.length || 0,
            tags: response.Tags || [],
        });
    }
    catch (err) {
        console.error("Error listing role tags:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Untag role
app.delete("/roles/:roleName/tags", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = zod_1.z.object({ tagKeys: zod_1.z.array(zod_1.z.string()) }).safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { tagKeys } = parsedBody.data;
        const command = new client_iam_1.UntagRoleCommand({
            RoleName: roleName,
            TagKeys: tagKeys,
        });
        await iamClient.send(command);
        res.json({
            message: `Tags removed from role ${roleName}`,
            tagsRemoved: tagKeys,
        });
    }
    catch (err) {
        console.error("Error untagging role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Tag policy
app.post("/policies/:policyArn/tags", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const parsedBody = zod_1.z.object({ tags: TagsArraySchema }).safeParse(req.body);
        if (!policyArn.startsWith("arn:aws:iam::") || !parsedBody.success) {
            return res.status(400).json({
                error: parsedBody.error?.errors || "Must be a valid IAM policy ARN",
            });
        }
        const { tags } = parsedBody.data;
        const command = new client_iam_1.TagPolicyCommand({
            PolicyArn: policyArn,
            Tags: tags.map(tag => ({ Key: tag.key, Value: tag.value })),
        });
        await iamClient.send(command);
        res.json({
            message: `Tags added to policy`,
            policyArn,
            tagsAdded: tags,
        });
    }
    catch (err) {
        console.error("Error tagging policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Policy not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List policy tags
app.get("/policies/:policyArn/tags", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.ListPolicyTagsCommand({ PolicyArn: policyArn });
        const response = await iamClient.send(command);
        res.json({
            count: response.Tags?.length || 0,
            tags: response.Tags || [],
            policyArn,
        });
    }
    catch (err) {
        console.error("Error listing policy tags:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Policy not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Untag policy
app.delete("/policies/:policyArn/tags", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        const parsedBody = zod_1.z.object({ tagKeys: zod_1.z.array(zod_1.z.string()) }).safeParse(req.body);
        if (!policyArn.startsWith("arn:aws:iam::") || !parsedBody.success) {
            return res.status(400).json({
                error: parsedBody.error?.errors || "Must be a valid IAM policy ARN",
            });
        }
        const { tagKeys } = parsedBody.data;
        const command = new client_iam_1.UntagPolicyCommand({
            PolicyArn: policyArn,
            TagKeys: tagKeys,
        });
        await iamClient.send(command);
        res.json({
            message: `Tags removed from policy`,
            policyArn,
            tagsRemoved: tagKeys,
        });
    }
    catch (err) {
        console.error("Error untagging policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Policy not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= MFA DEVICES MANAGEMENT =================
// Create virtual MFA device
app.post("/mfa/virtual", async (req, res) => {
    try {
        const { virtualMFADeviceName, path } = req.body;
        if (!virtualMFADeviceName) {
            return res.status(400).json({ error: "Virtual MFA device name is required" });
        }
        const command = new client_iam_1.CreateVirtualMFADeviceCommand({
            VirtualMFADeviceName: virtualMFADeviceName,
            Path: path || "/",
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Virtual MFA device ${virtualMFADeviceName} created`,
            virtualMFADevice: {
                serialNumber: response.VirtualMFADevice?.SerialNumber,
                qrCodePNG: response.VirtualMFADevice?.QRCodePNG,
                base32StringSeed: response.VirtualMFADevice?.Base32StringSeed,
            },
        });
    }
    catch (err) {
        console.error("Error creating virtual MFA device:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "Virtual MFA device already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Enable MFA device for user
app.post("/users/:username/mfa/enable", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = MFADeviceSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { serialNumber, authenticationCode1, authenticationCode2 } = parsedBody.data;
        const command = new client_iam_1.EnableMFADeviceCommand({
            UserName: username,
            SerialNumber: serialNumber,
            AuthenticationCode1: authenticationCode1,
            AuthenticationCode2: authenticationCode2,
        });
        await iamClient.send(command);
        res.json({
            message: `MFA device enabled for user ${username}`,
            serialNumber,
        });
    }
    catch (err) {
        console.error("Error enabling MFA device:", err);
        if (err.name === "InvalidAuthenticationCodeException") {
            return res.status(400).json({ error: "Invalid authentication codes" });
        }
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "MFA device already enabled for user" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List MFA devices for user
app.get("/users/:username/mfa", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.ListMFADevicesCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json({
            count: response.MFADevices?.length || 0,
            mfaDevices: response.MFADevices || [],
        });
    }
    catch (err) {
        console.error("Error listing MFA devices:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Deactivate MFA device
app.post("/users/:username/mfa/deactivate", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const { serialNumber } = req.body;
        if (!parsedParams.success || !serialNumber) {
            return res.status(400).json({
                error: parsedParams.error?.errors || "Serial number is required",
            });
        }
        const { username } = parsedParams.data;
        const command = new client_iam_1.DeactivateMFADeviceCommand({
            UserName: username,
            SerialNumber: serialNumber,
        });
        await iamClient.send(command);
        res.json({
            message: `MFA device deactivated for user ${username}`,
            serialNumber,
        });
    }
    catch (err) {
        console.error("Error deactivating MFA device:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User or MFA device not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete virtual MFA device
app.delete("/mfa/virtual/:serialNumber", async (req, res) => {
    try {
        const { serialNumber } = req.params;
        if (!serialNumber) {
            return res.status(400).json({ error: "Serial number is required" });
        }
        const command = new client_iam_1.DeleteVirtualMFADeviceCommand({
            SerialNumber: decodeURIComponent(serialNumber),
        });
        await iamClient.send(command);
        res.json({
            message: `Virtual MFA device deleted`,
            serialNumber: decodeURIComponent(serialNumber),
        });
    }
    catch (err) {
        console.error("Error deleting virtual MFA device:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Virtual MFA device not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "MFA device is assigned to a user and cannot be deleted"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= PASSWORD POLICY =================
// Get account password policy
app.get("/account/password-policy", async (req, res) => {
    try {
        const command = new client_iam_1.GetAccountPasswordPolicyCommand({});
        const response = await iamClient.send(command);
        res.json({
            passwordPolicy: response.PasswordPolicy,
        });
    }
    catch (err) {
        console.error("Error getting password policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "No password policy is set for this account"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Update account password policy
app.put("/account/password-policy", async (req, res) => {
    try {
        const parsedBody = PasswordPolicySchema.safeParse(req.body);
        if (!parsedBody.success) {
            return res.status(400).json({ error: parsedBody.error.errors });
        }
        const command = new client_iam_1.UpdateAccountPasswordPolicyCommand(parsedBody.data);
        await iamClient.send(command);
        res.json({
            message: "Account password policy updated successfully",
            updatedPolicy: parsedBody.data,
        });
    }
    catch (err) {
        console.error("Error updating password policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// Delete account password policy
app.delete("/account/password-policy", async (req, res) => {
    try {
        const command = new client_iam_1.DeleteAccountPasswordPolicyCommand({});
        await iamClient.send(command);
        res.json({
            message: "Account password policy deleted successfully",
        });
    }
    catch (err) {
        console.error("Error deleting password policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "No password policy exists to delete"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= INSTANCE PROFILES =================
// Create instance profile
app.post("/instance-profiles", async (req, res) => {
    try {
        const parsedBody = InstanceProfileSchema.safeParse(req.body);
        if (!parsedBody.success) {
            return res.status(400).json({ error: parsedBody.error.errors });
        }
        const { instanceProfileName, path } = parsedBody.data;
        const command = new client_iam_1.CreateInstanceProfileCommand({
            InstanceProfileName: instanceProfileName,
            Path: path,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Instance profile ${instanceProfileName} created`,
            instanceProfile: response.InstanceProfile,
        });
    }
    catch (err) {
        console.error("Error creating instance profile:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "Instance profile already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// List instance profiles
app.get("/instance-profiles", async (req, res) => {
    try {
        const { pathPrefix, maxItems, marker } = req.query;
        const command = new client_iam_1.ListInstanceProfilesCommand({
            PathPrefix: pathPrefix,
            MaxItems: maxItems ? parseInt(maxItems) : undefined,
            Marker: marker,
        });
        const response = await iamClient.send(command);
        res.json({
            count: response.InstanceProfiles?.length || 0,
            instanceProfiles: response.InstanceProfiles || [],
            isTruncated: response.IsTruncated,
            marker: response.Marker,
        });
    }
    catch (err) {
        console.error("Error listing instance profiles:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get instance profile
app.get("/instance-profiles/:instanceProfileName", async (req, res) => {
    try {
        const { instanceProfileName } = req.params;
        if (!instanceProfileName) {
            return res.status(400).json({ error: "Instance profile name is required" });
        }
        const command = new client_iam_1.GetInstanceProfileCommand({
            InstanceProfileName: instanceProfileName,
        });
        const response = await iamClient.send(command);
        res.json({
            instanceProfile: response.InstanceProfile,
        });
    }
    catch (err) {
        console.error("Error getting instance profile:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Instance profile not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Add role to instance profile
app.post("/instance-profiles/:instanceProfileName/roles", async (req, res) => {
    try {
        const { instanceProfileName } = req.params;
        const { roleName } = req.body;
        if (!instanceProfileName || !roleName) {
            return res.status(400).json({
                error: "Instance profile name and role name are required"
            });
        }
        const command = new client_iam_1.AddRoleToInstanceProfileCommand({
            InstanceProfileName: instanceProfileName,
            RoleName: roleName,
        });
        await iamClient.send(command);
        res.json({
            message: `Role ${roleName} added to instance profile ${instanceProfileName}`,
        });
    }
    catch (err) {
        console.error("Error adding role to instance profile:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "Instance profile or role not found"
            });
        }
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({
                error: "Role is already associated with this instance profile"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Remove role from instance profile
app.delete("/instance-profiles/:instanceProfileName/roles/:roleName", async (req, res) => {
    try {
        const { instanceProfileName, roleName } = req.params;
        if (!instanceProfileName || !roleName) {
            return res.status(400).json({
                error: "Instance profile name and role name are required"
            });
        }
        const command = new client_iam_1.RemoveRoleFromInstanceProfileCommand({
            InstanceProfileName: instanceProfileName,
            RoleName: roleName,
        });
        await iamClient.send(command);
        res.json({
            message: `Role ${roleName} removed from instance profile ${instanceProfileName}`,
        });
    }
    catch (err) {
        console.error("Error removing role from instance profile:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "Instance profile or role not found"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete instance profile
app.delete("/instance-profiles/:instanceProfileName", async (req, res) => {
    try {
        const { instanceProfileName } = req.params;
        if (!instanceProfileName) {
            return res.status(400).json({ error: "Instance profile name is required" });
        }
        const command = new client_iam_1.DeleteInstanceProfileCommand({
            InstanceProfileName: instanceProfileName,
        });
        await iamClient.send(command);
        res.json({
            message: `Instance profile ${instanceProfileName} deleted`,
        });
    }
    catch (err) {
        console.error("Error deleting instance profile:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Instance profile not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "Instance profile has associated roles and cannot be deleted"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= SERVICE-LINKED ROLES =================
// Create service-linked role
app.post("/service-linked-roles", async (req, res) => {
    try {
        const { awsServiceName, description, customSuffix } = req.body;
        if (!awsServiceName) {
            return res.status(400).json({ error: "AWS service name is required" });
        }
        const command = new client_iam_1.CreateServiceLinkedRoleCommand({
            AWSServiceName: awsServiceName,
            Description: description,
            CustomSuffix: customSuffix,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Service-linked role created for ${awsServiceName}`,
            role: response.Role,
        });
    }
    catch (err) {
        console.error("Error creating service-linked role:", err);
        if (err.name === "InvalidInputException") {
            return res.status(400).json({ error: "Invalid AWS service name" });
        }
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({
                error: "Service-linked role already exists for this service"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete service-linked role
app.delete("/service-linked-roles/:roleName", async (req, res) => {
    try {
        const { roleName } = req.params;
        if (!roleName) {
            return res.status(400).json({ error: "Role name is required" });
        }
        const command = new client_iam_1.DeleteServiceLinkedRoleCommand({
            RoleName: roleName,
        });
        const response = await iamClient.send(command);
        res.json({
            message: `Service-linked role deletion initiated`,
            deletionTaskId: response.DeletionTaskId,
            roleName,
        });
    }
    catch (err) {
        console.error("Error deleting service-linked role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Service-linked role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= CREDENTIAL REPORTS =================
// Generate credential report
app.post("/credential-report/generate", async (req, res) => {
    try {
        const command = new client_iam_1.GenerateCredentialReportCommand({});
        const response = await iamClient.send(command);
        res.json({
            message: "Credential report generation started",
            state: response.State,
            description: response.Description,
        });
    }
    catch (err) {
        console.error("Error generating credential report:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get credential report
app.get("/credential-report", async (req, res) => {
    try {
        const command = new client_iam_1.GetCredentialReportCommand({});
        const response = await iamClient.send(command);
        res.json({
            content: response.Content?.toString('utf-8'),
            reportFormat: response.ReportFormat,
            generatedTime: response.GeneratedTime,
            isTruncated: response.IsTruncated,
        });
    }
    catch (err) {
        console.error("Error getting credential report:", err);
        if (err.name === "ReportNotPresentException") {
            return res.status(404).json({
                error: "No credential report available. Generate one first."
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= POLICY SIMULATION =================
// Simulate principal policy
app.post("/simulate-policy", async (req, res) => {
    try {
        const parsedBody = SimulatePolicySchema.safeParse(req.body);
        if (!parsedBody.success) {
            return res.status(400).json({ error: parsedBody.error.errors });
        }
        const { actionNames, resourceArns, contextEntries } = parsedBody.data;
        const { policySourceArn, policyInputList } = req.body;
        const command = new client_iam_1.SimulatePrincipalPolicyCommand({
            PolicySourceArn: policySourceArn,
            PolicyInputList: policyInputList,
            ActionNames: actionNames,
            ResourceArns: resourceArns,
            ContextEntries: contextEntries,
        });
        const response = await iamClient.send(command);
        res.json({
            evaluationResults: response.EvaluationResults,
            isTruncated: response.IsTruncated,
            marker: response.Marker,
        });
    }
    catch (err) {
        console.error("Error simulating policy:", err);
        if (err.name === "InvalidInputException") {
            return res.status(400).json({ error: "Invalid input parameters" });
        }
        res.status(500).json({ error: err.message });
    }
});
// ================= HEALTH CHECK =================
app.get("/health", async (req, res) => {
    try {
        // Test AWS connectivity
        const accountId = await getAccountId();
        res.json({
            status: "healthy",
            timestamp: new Date().toISOString(),
            awsAccount: accountId,
            region: process.env.AWS_DEFAULT_REGION,
            service: "IAM Management API",
            port: 3005,
        });
    }
    catch (err) {
        console.error("Health check failed:", err);
        res.status(503).json({
            status: "unhealthy",
            error: err.message,
            timestamp: new Date().toISOString(),
        });
    }
});
// ================= ERROR HANDLING =================
app.use((err, req, res, next) => {
    console.error("Unhandled error:", err);
    res.status(500).json({
        error: "Internal server error",
        message: err.message,
    });
});
app.use((req, res) => {
    res.status(404).json({
        error: "Endpoint not found",
        path: req.path,
        method: req.method,
    });
});
// ================= SERVER STARTUP =================
const PORT = process.env.PORT || 3005;
app.listen(PORT, () => {
    console.log(`🚀 IAM Management API server running on port ${PORT}`);
    console.log(`📋 Health check: http://localhost:${PORT}/health`);
    console.log(`🔐 AWS Region: ${process.env.AWS_DEFAULT_REGION}`);
    console.log(`📝 Available endpoints:`);
    console.log(`
  ACCESS KEYS:
  POST   /users/:username/access-keys                    - Create access key
  GET    /users/:username/access-keys                    - List access keys
  PUT    /users/:username/access-keys/:accessKeyId/status - Update key status
  DELETE /users/:username/access-keys/:accessKeyId       - Delete access key

  INLINE POLICIES (USERS):
  GET    /users/:username/policies/inline                - List user inline policies
  GET    /users/:username/policies/inline/:policyName    - Get user inline policy
  PUT    /users/:username/policies/inline/:policyName    - Create/update user inline policy
  DELETE /users/:username/policies/inline/:policyName    - Delete user inline policy

  INLINE POLICIES (ROLES):
  GET    /roles/:roleName/policies/inline                - List role inline policies
  GET    /roles/:roleName/policies/inline/:policyName    - Get role inline policy
  PUT    /roles/:roleName/policies/inline/:policyName    - Create/update role inline policy
  DELETE /roles/:roleName/policies/inline/:policyName    - Delete role inline policy

  INLINE POLICIES (GROUPS):
  GET    /groups/:groupName/policies/inline              - List group inline policies
  GET    /groups/:groupName/policies/inline/:policyName  - Get group inline policy
  PUT    /groups/:groupName/policies/inline/:policyName  - Create/update group inline policy
  DELETE /groups/:groupName/policies/inline/:policyName  - Delete group inline policy

  POLICY VERSIONS & DOCUMENTS:
  GET    /policies/:policyArn/versions                   - List policy versions
  GET    /policies/:policyArn/versions/:versionId        - Get policy version document
  GET    /policies/:policyArn/document                   - Get current policy document
  POST   /policies/:policyArn/versions                   - Create new policy version
  PUT    /policies/:policyArn/default-version            - Set default policy version
  DELETE /policies/:policyArn/versions/:versionId        - Delete policy version

  TRUST POLICIES:
  GET    /roles/:roleName/trust-policy                   - Get role trust policy
  PUT    /roles/:roleName/trust-policy                   - Update role trust policy
  PUT    /roles/:roleName                                - Update role properties

  TAGS:
  POST   /users/:username/tags                           - Tag user
  GET    /users/:username/tags                           - List user tags
  DELETE /users/:username/tags                           - Untag user
  POST   /roles/:roleName/tags                           - Tag role
  GET    /roles/:roleName/tags                           - List role tags
  DELETE /roles/:roleName/tags                           - Untag role
  POST   /policies/:policyArn/tags                       - Tag policy
  GET    /policies/:policyArn/tags                       - List policy tags
  DELETE /policies/:policyArn/tags                       - Untag policy

  MFA DEVICES:
  POST   /mfa/virtual                                    - Create virtual MFA device
  POST   /users/:username/mfa/enable                     - Enable MFA device for user
  GET    /users/:username/mfa                            - List user MFA devices
  POST   /users/:username/mfa/deactivate                 - Deactivate MFA device
  DELETE /mfa/virtual/:serialNumber                      - Delete virtual MFA device

  PASSWORD POLICY:
  GET    /account/password-policy                        - Get account password policy
  PUT    /account/password-policy                        - Update account password policy
  DELETE /account/password-policy                        - Delete account password policy

  INSTANCE PROFILES:
  POST   /instance-profiles                              - Create instance profile
  GET    /instance-profiles                              - List instance profiles
  GET    /instance-profiles/:instanceProfileName         - Get instance profile
  POST   /instance-profiles/:instanceProfileName/roles   - Add role to instance profile
  DELETE /instance-profiles/:instanceProfileName/roles/:roleName - Remove role from instance profile
  DELETE /instance-profiles/:instanceProfileName         - Delete instance profile

  SERVICE-LINKED ROLES:
  POST   /service-linked-roles                           - Create service-linked role
  DELETE /service-linked-roles/:roleName                 - Delete service-linked role

  CREDENTIAL REPORTS:
  POST   /credential-report/generate                     - Generate credential report
  GET    /credential-report                              - Get credential report

  POLICY SIMULATION:
  POST   /simulate-policy                                - Simulate principal policy

  HEALTH:
  GET    /health                                         - Health check
  `);
});
exports.default = app;
