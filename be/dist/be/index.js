"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const dotenv_1 = __importDefault(require("dotenv"));
const client_sts_1 = require("@aws-sdk/client-sts");
const client_iam_1 = require("@aws-sdk/client-iam");
const client_sts_2 = require("@aws-sdk/client-sts");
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
const stsClient = new client_sts_2.STSClient({
    region: process.env.AWS_DEFAULT_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
// ------------------- Helper Functions -------------------
// Helper function to generate AWS-compliant password
function generateAWSCompliantPassword() {
    const length = 12;
    const lowercase = 'abcdefghijklmnopqrstuvwxyz';
    const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const numbers = '0123456789';
    const symbols = '!@#$%^&*';
    // Ensure at least one of each required character type
    let password = '';
    password += lowercase[Math.floor(Math.random() * lowercase.length)];
    password += uppercase[Math.floor(Math.random() * uppercase.length)];
    password += numbers[Math.floor(Math.random() * numbers.length)];
    password += symbols[Math.floor(Math.random() * symbols.length)];
    // Fill the rest randomly
    const allChars = lowercase + uppercase + numbers + symbols;
    for (let i = password.length; i < length; i++) {
        password += allChars[Math.floor(Math.random() * allChars.length)];
    }
    // Shuffle the password
    return password.split('').sort(() => 0.5 - Math.random()).join('');
}
// Helper function to get AWS Account ID
async function getAccountId() {
    try {
        const command = new client_sts_2.GetCallerIdentityCommand({});
        const result = await stsClient.send(command);
        return result.Account;
    }
    catch (error) {
        console.error("Error getting account ID:", error);
        // Fallback - you might want to hardcode this or get from environment
        return process.env.AWS_ACCOUNT_ID || 'YOUR-ACCOUNT-ID';
    }
}
// ------------------- Zod Schemas -------------------
const UsernameSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required"),
});
const PolicySchema = zod_1.z.object({
    policyArn: zod_1.z.string().startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN"),
});
const CreateUserSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required").max(64, "Username too long"),
    path: zod_1.z.string().optional().default("/"),
});
const ConsoleAccessSchema = zod_1.z.object({
    passwordResetRequired: zod_1.z.boolean().optional().default(true),
    generatePassword: zod_1.z.boolean().optional().default(true),
    customPassword: zod_1.z.string().min(8, "Password must be at least 8 characters").optional(),
});
const RoleNameSchema = zod_1.z.object({
    roleName: zod_1.z.string().min(1, "Role name is required"),
});
const GroupNameSchema = zod_1.z.object({
    groupName: zod_1.z.string().min(1, "Group name is required"),
});
const CreateRoleSchema = zod_1.z.object({
    roleName: zod_1.z.string().min(1, "Role name is required").max(64, "Role name too long"),
    assumeRolePolicyDocument: zod_1.z.string().min(1, "Assume role policy document is required"),
    path: zod_1.z.string().optional().default("/"),
    description: zod_1.z.string().optional(),
});
const CreateGroupSchema = zod_1.z.object({
    groupName: zod_1.z.string().min(1, "Group name is required").max(64, "Group name too long"),
    path: zod_1.z.string().optional().default("/"),
});
const AddRemoveUserGroupSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required"),
});
const CreatePolicySchema = zod_1.z.object({
    policyName: zod_1.z.string().min(1, "Policy name is required").max(128, "Policy name too long"),
    policyDocument: zod_1.z.string().min(1, "Policy document is required"),
    path: zod_1.z.string().optional().default("/"),
    description: zod_1.z.string().optional(),
});
const AssumeRoleSchema = zod_1.z.object({
    roleSessionName: zod_1.z.string().min(1, "Role session name is required"),
    durationSeconds: zod_1.z.number().min(900).max(43200).optional().default(3600), // 15 min to 12 hours
});
// ------------------- Endpoints -------------------
// 1. List all users
app.get("/users", async (req, res) => {
    try {
        const command = new client_iam_1.ListUsersCommand({});
        const response = await iamClient.send(command);
        res.json({
            count: response.Users?.length || 0,
            users: response.Users || [],
        });
    }
    catch (err) {
        console.error("Error fetching users:", err);
        res.status(500).json({ error: err.message });
    }
});
// 2. Get single user by username
app.get("/users/:username", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.GetUserCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json(response.User);
    }
    catch (err) {
        console.error("Error fetching user:", err);
        res.status(500).json({ error: err.message });
    }
});
// 3. List attached policies of a user
app.get("/users/:username/policies", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.ListAttachedUserPoliciesCommand({ UserName: username });
        const response = await iamClient.send(command);
        res.json({
            count: response.AttachedPolicies?.length || 0,
            policies: response.AttachedPolicies || [],
        });
    }
    catch (err) {
        console.error("Error fetching user policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// 4. Attach a policy to a user
app.post("/users/:username/policies/attach", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.AttachUserPolicyCommand({
            UserName: username,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy attached to ${username}` });
    }
    catch (err) {
        console.error("Error attaching policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// 5. Detach a policy from a user
app.post("/users/:username/policies/detach", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.DetachUserPolicyCommand({
            UserName: username,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy detached from ${username}` });
    }
    catch (err) {
        console.error("Error detaching policy:", err);
        res.status(500).json({ error: err.message });
    }
});
// 6. Create a new IAM user
app.post("/users", async (req, res) => {
    try {
        const parsed = CreateUserSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username, path } = parsed.data;
        const command = new client_iam_1.CreateUserCommand({
            UserName: username,
            Path: path,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `User ${username} created successfully`,
            user: response.User,
        });
    }
    catch (err) {
        console.error("Error creating user:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "User already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// 7. Delete an IAM user
app.delete("/users/:username", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.DeleteUserCommand({
            UserName: username,
        });
        await iamClient.send(command);
        res.json({
            message: `User ${username} deleted successfully`,
        });
    }
    catch (err) {
        console.error("Error deleting user:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "User not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "Cannot delete user. User has attached policies or belongs to groups. Please detach all policies and remove from groups first."
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// 8. Enable console access for a user (FIXED VERSION)
app.post("/users/:username/console-access", async (req, res) => {
    try {
        const parsedParams = UsernameSchema.safeParse(req.params);
        const parsedBody = ConsoleAccessSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { username } = parsedParams.data;
        const { passwordResetRequired, generatePassword, customPassword } = parsedBody.data;
        // AWS DOES NOT generate passwords automatically - we must provide one
        let password;
        if (customPassword) {
            // Use provided custom password
            password = customPassword;
        }
        else {
            // Generate AWS-compliant password ourselves
            password = generateAWSCompliantPassword();
        }
        console.log("Generated password:", password);
        // CreateLoginProfileCommand ALWAYS requires a password
        const command = new client_iam_1.CreateLoginProfileCommand({
            UserName: username,
            Password: password, // This is REQUIRED - AWS doesn't generate it
            PasswordResetRequired: passwordResetRequired === true,
        });
        await iamClient.send(command);
        // Get account ID for correct console URL
        const accountId = await getAccountId();
        // Correct console URL format
        const consoleUrl = `https://${accountId}.signin.aws.amazon.com/console`;
        const response = {
            message: `Console access enabled for ${username}`,
            username: username,
            consoleUrl: consoleUrl,
            accountSignInUrl: consoleUrl, // Alternative naming
            accountId: accountId,
            passwordResetRequired: passwordResetRequired,
            // ALWAYS include password since we generate it ourselves
            temporaryPassword: password,
            note: "User must change password on first login if passwordResetRequired is true",
            instructions: `Go to ${consoleUrl} and sign in with username: ${username}`
        };
        res.status(201).json(response);
    }
    catch (err) {
        console.error("Error enabling console access:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({
                error: "Console access already enabled for this user"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// 9. Get console access info (without password) - UPDATED
app.get("/users/:username/console-access", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.GetLoginProfileCommand({
            UserName: username,
        });
        const response = await iamClient.send(command);
        // Get account ID for correct console URL
        const accountId = await getAccountId();
        const consoleUrl = `https://${accountId}.signin.aws.amazon.com/console`;
        res.json({
            username: username,
            consoleAccessEnabled: true,
            loginProfile: response.LoginProfile,
            consoleUrl: consoleUrl,
            accountId: accountId,
        });
    }
    catch (err) {
        console.error("Error getting console access info:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "Console access not enabled for this user",
                consoleAccessEnabled: false
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// 10. Disable console access for a user
app.delete("/users/:username/console-access", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const command = new client_iam_1.DeleteLoginProfileCommand({
            UserName: username,
        });
        await iamClient.send(command);
        res.json({
            message: `Console access disabled for ${username}`,
        });
    }
    catch (err) {
        console.error("Error disabling console access:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({
                error: "Console access was not enabled for this user"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// List all roles
app.get("/roles", async (req, res) => {
    try {
        const command = new client_iam_1.ListRolesCommand({});
        const response = await iamClient.send(command);
        res.json({
            count: response.Roles?.length || 0,
            roles: response.Roles || [],
        });
    }
    catch (err) {
        console.error("Error fetching roles:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get single role by name
app.get("/roles/:roleName", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.GetRoleCommand({ RoleName: roleName });
        const response = await iamClient.send(command);
        res.json(response.Role);
    }
    catch (err) {
        console.error("Error fetching role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Create a new IAM role
app.post("/roles", async (req, res) => {
    try {
        const parsed = CreateRoleSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName, assumeRolePolicyDocument, path, description } = parsed.data;
        const command = new client_iam_1.CreateRoleCommand({
            RoleName: roleName,
            AssumeRolePolicyDocument: assumeRolePolicyDocument,
            Path: path,
            Description: description,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Role ${roleName} created successfully`,
            role: response.Role,
        });
    }
    catch (err) {
        console.error("Error creating role:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "Role already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete an IAM role
app.delete("/roles/:roleName", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.DeleteRoleCommand({
            RoleName: roleName,
        });
        await iamClient.send(command);
        res.json({
            message: `Role ${roleName} deleted successfully`,
        });
    }
    catch (err) {
        console.error("Error deleting role:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Role not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "Cannot delete role. Role has attached policies. Please detach all policies first."
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// List attached policies of a role
app.get("/roles/:roleName/policies", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const command = new client_iam_1.ListAttachedRolePoliciesCommand({ RoleName: roleName });
        const response = await iamClient.send(command);
        res.json({
            count: response.AttachedPolicies?.length || 0,
            policies: response.AttachedPolicies || [],
        });
    }
    catch (err) {
        console.error("Error fetching role policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Attach a policy to a role
app.post("/roles/:roleName/policies/attach", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.AttachRolePolicyCommand({
            RoleName: roleName,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy attached to role ${roleName}` });
    }
    catch (err) {
        console.error("Error attaching policy to role:", err);
        res.status(500).json({ error: err.message });
    }
});
// Detach a policy from a role
app.post("/roles/:roleName/policies/detach", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.DetachRolePolicyCommand({
            RoleName: roleName,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy detached from role ${roleName}` });
    }
    catch (err) {
        console.error("Error detaching policy from role:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= STS ASSUME ROLE ENDPOINT =================
// Assume role (returns temporary credentials)
app.post("/roles/:roleName/assume", async (req, res) => {
    try {
        const parsedParams = RoleNameSchema.safeParse(req.params);
        const parsedBody = AssumeRoleSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { roleName } = parsedParams.data;
        const { roleSessionName, durationSeconds } = parsedBody.data;
        // Get account ID to construct role ARN
        const accountId = await getAccountId();
        const roleArn = `arn:aws:iam::${accountId}:role/${roleName}`;
        const command = new client_sts_1.AssumeRoleCommand({
            RoleArn: roleArn,
            RoleSessionName: roleSessionName,
            DurationSeconds: durationSeconds,
        });
        const response = await stsClient.send(command);
        res.json({
            message: `Successfully assumed role ${roleName}`,
            credentials: {
                accessKeyId: response.Credentials?.AccessKeyId,
                secretAccessKey: response.Credentials?.SecretAccessKey,
                sessionToken: response.Credentials?.SessionToken,
                expiration: response.Credentials?.Expiration,
            },
            assumedRoleUser: response.AssumedRoleUser,
            packedPolicySize: response.PackedPolicySize,
        });
    }
    catch (err) {
        console.error("Error assuming role:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= IAM GROUPS ENDPOINTS =================
// List all groups
app.get("/groups", async (req, res) => {
    try {
        const command = new client_iam_1.ListGroupsCommand({});
        const response = await iamClient.send(command);
        res.json({
            count: response.Groups?.length || 0,
            groups: response.Groups || [],
        });
    }
    catch (err) {
        console.error("Error fetching groups:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get single group by name
app.get("/groups/:groupName", async (req, res) => {
    try {
        const parsed = GroupNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName } = parsed.data;
        const command = new client_iam_1.GetGroupCommand({ GroupName: groupName });
        const response = await iamClient.send(command);
        res.json({
            group: response.Group,
            users: response.Users || [],
        });
    }
    catch (err) {
        console.error("Error fetching group:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Group not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Create a new IAM group
app.post("/groups", async (req, res) => {
    try {
        const parsed = CreateGroupSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName, path } = parsed.data;
        const command = new client_iam_1.CreateGroupCommand({
            GroupName: groupName,
            Path: path,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Group ${groupName} created successfully`,
            group: response.Group,
        });
    }
    catch (err) {
        console.error("Error creating group:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "Group already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete an IAM group
app.delete("/groups/:groupName", async (req, res) => {
    try {
        const parsed = GroupNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName } = parsed.data;
        const command = new client_iam_1.DeleteGroupCommand({
            GroupName: groupName,
        });
        await iamClient.send(command);
        res.json({
            message: `Group ${groupName} deleted successfully`,
        });
    }
    catch (err) {
        console.error("Error deleting group:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Group not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "Cannot delete group. Group has users or attached policies. Please remove all users and detach all policies first."
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Add user to group
app.post("/groups/:groupName/add-user", async (req, res) => {
    try {
        const parsedParams = GroupNameSchema.safeParse(req.params);
        const parsedBody = AddRemoveUserGroupSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { groupName } = parsedParams.data;
        const { username } = parsedBody.data;
        const command = new client_iam_1.AddUserToGroupCommand({
            GroupName: groupName,
            UserName: username,
        });
        await iamClient.send(command);
        res.json({ message: `User ${username} added to group ${groupName}` });
    }
    catch (err) {
        console.error("Error adding user to group:", err);
        res.status(500).json({ error: err.message });
    }
});
// Remove user from group
app.post("/groups/:groupName/remove-user", async (req, res) => {
    try {
        const parsedParams = GroupNameSchema.safeParse(req.params);
        const parsedBody = AddRemoveUserGroupSchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { groupName } = parsedParams.data;
        const { username } = parsedBody.data;
        const command = new client_iam_1.RemoveUserFromGroupCommand({
            GroupName: groupName,
            UserName: username,
        });
        await iamClient.send(command);
        res.json({ message: `User ${username} removed from group ${groupName}` });
    }
    catch (err) {
        console.error("Error removing user from group:", err);
        res.status(500).json({ error: err.message });
    }
});
// List attached policies of a group
app.get("/groups/:groupName/policies", async (req, res) => {
    try {
        const parsed = GroupNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName } = parsed.data;
        const command = new client_iam_1.ListAttachedGroupPoliciesCommand({ GroupName: groupName });
        const response = await iamClient.send(command);
        res.json({
            count: response.AttachedPolicies?.length || 0,
            policies: response.AttachedPolicies || [],
        });
    }
    catch (err) {
        console.error("Error fetching group policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Attach a policy to a group
app.post("/groups/:groupName/policies/attach", async (req, res) => {
    try {
        const parsedParams = GroupNameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { groupName } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.AttachGroupPolicyCommand({
            GroupName: groupName,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy attached to group ${groupName}` });
    }
    catch (err) {
        console.error("Error attaching policy to group:", err);
        res.status(500).json({ error: err.message });
    }
});
// Detach a policy from a group
app.post("/groups/:groupName/policies/detach", async (req, res) => {
    try {
        const parsedParams = GroupNameSchema.safeParse(req.params);
        const parsedBody = PolicySchema.safeParse(req.body);
        if (!parsedParams.success || !parsedBody.success) {
            return res.status(400).json({
                error: parsedParams.error?.errors || parsedBody.error?.errors,
            });
        }
        const { groupName } = parsedParams.data;
        const { policyArn } = parsedBody.data;
        const command = new client_iam_1.DetachGroupPolicyCommand({
            GroupName: groupName,
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({ message: `Policy detached from group ${groupName}` });
    }
    catch (err) {
        console.error("Error detaching policy from group:", err);
        res.status(500).json({ error: err.message });
    }
});
// ================= IAM POLICIES ENDPOINTS =================
// List customer-managed policies
app.get("/policies", async (req, res) => {
    try {
        const command = new client_iam_1.ListPoliciesCommand({
            Scope: "Local", // Only customer-managed policies
        });
        const response = await iamClient.send(command);
        res.json({
            count: response.Policies?.length || 0,
            policies: response.Policies || [],
        });
    }
    catch (err) {
        console.error("Error fetching policies:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get single policy by ARN
app.get("/policies/:policyArn", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.GetPolicyCommand({ PolicyArn: policyArn });
        const response = await iamClient.send(command);
        res.json(response.Policy);
    }
    catch (err) {
        console.error("Error fetching policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Policy not found" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Create a new custom policy
app.post("/policies", async (req, res) => {
    try {
        const parsed = CreatePolicySchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { policyName, policyDocument, path, description } = parsed.data;
        const command = new client_iam_1.CreatePolicyCommand({
            PolicyName: policyName,
            PolicyDocument: policyDocument,
            Path: path,
            Description: description,
        });
        const response = await iamClient.send(command);
        res.status(201).json({
            message: `Policy ${policyName} created successfully`,
            policy: response.Policy,
        });
    }
    catch (err) {
        console.error("Error creating policy:", err);
        if (err.name === "EntityAlreadyExistsException") {
            return res.status(409).json({ error: "Policy already exists" });
        }
        res.status(500).json({ error: err.message });
    }
});
// Delete a custom policy
app.delete("/policies/:policyArn", async (req, res) => {
    try {
        const policyArn = decodeURIComponent(req.params.policyArn);
        if (!policyArn.startsWith("arn:aws:iam::")) {
            return res.status(400).json({ error: "Must be a valid IAM policy ARN" });
        }
        const command = new client_iam_1.DeletePolicyCommand({
            PolicyArn: policyArn,
        });
        await iamClient.send(command);
        res.json({
            message: `Policy deleted successfully`,
        });
    }
    catch (err) {
        console.error("Error deleting policy:", err);
        if (err.name === "NoSuchEntityException") {
            return res.status(404).json({ error: "Policy not found" });
        }
        if (err.name === "DeleteConflictException") {
            return res.status(409).json({
                error: "Cannot delete policy. Policy is attached to users, groups, or roles. Please detach it first."
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// ------------------- Server -------------------
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`🚀 IAM API running on http://localhost:${PORT}`);
});
