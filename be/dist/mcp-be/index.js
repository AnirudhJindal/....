"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const node_crypto_1 = require("node:crypto");
const mcp_js_1 = require("@modelcontextprotocol/sdk/server/mcp.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const zod_1 = require("zod");
const cors_1 = __importDefault(require("cors"));
const axios_1 = __importDefault(require("axios"));
// EXPRESS SERVER SETUP
const app = (0, express_1.default)();
app.use((0, cors_1.default)({
    origin: '*',
    credentials: false,
    exposedHeaders: ['Mcp-Session-Id'],
    allowedHeaders: ['Content-Type', 'mcp-session-id', 'mcp-protocol-version', 'Authorization'], // Added Authorization
}));
app.use(express_1.default.json());
// SESSION MANAGEMENT
const transports = {};
// ADD THIS PROTECTION TO YOUR MCP ENDPOINT
//app.use(['/mcp'], descopeMcpBearerAuth(provider));
// MAIN MCP REQUEST HANDLER - YOUR EXISTING CODE STAYS THE SAME
app.post('/mcp', async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    let transport;
    //@ts-ignore transports are a object and session id can be a string in [] check later
    if (sessionId && transports[sessionId]) {
        //@ts-ignore transports are a object and session id can be a string in [] check later
        transport = transports[sessionId];
    }
    else if (!sessionId && (0, types_js_1.isInitializeRequest)(req.body)) {
        transport = new streamableHttp_js_1.StreamableHTTPServerTransport({
            sessionIdGenerator: () => (0, node_crypto_1.randomUUID)(),
            onsessioninitialized: (sessionId) => {
                transports[sessionId] = transport;
            },
        });
        transport.onclose = () => {
            if (transport.sessionId) {
                delete transports[transport.sessionId];
            }
        };
        const server = new mcp_js_1.McpServer({
            name: "ge-project",
            version: "1.0.0"
        });
        // 1. List all IAM users (no input required)
        server.registerTool("list_iam_users", {
            title: "List_IAM_Users",
            description: "Fetches all IAM users in the AWS account. No input is required. Useful for auditing and viewing all users including their IDs, creation dates, and other metadata.",
            inputSchema: {
                userId: zod_1.z.string().describe("the userid that requested this"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.get("http://localhost:3001/users");
                return {
                    content: [
                        {
                            type: "text",
                            text: `Fetched IAM users: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching IAM users: ${error.message}` }],
                };
            }
        });
        // 2. Get a single IAM user
        server.registerTool("get_iam_user", {
            title: "Get_IAM_User",
            description: "Fetches details of a specific IAM user by username. Returns ARN, ID, creation date, and last login info. Useful for inspecting permissions and metadata of a particular user.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The exact username of the IAM user to fetch. Must match the IAM username exactly (case-sensitive). Example: 'deploy-bot'. Required field.")
            },
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/users/${username}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `User details for ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching user: ${error.message}` }],
                };
            }
        });
        // 3. List user policies
        server.registerTool("list_user_policies", {
            title: "List_User_Policies",
            description: "Retrieves all IAM policies currently attached to a specific user. Returns a list of policy ARNs and details, or an empty list if the user has no policies. Useful for auditing and ensuring appropriate permissions.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The exact username of the IAM user whose policies you want to list. Example: 'deploy-bot'. Required field.")
            },
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/users/${username}/policies`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Policies for ${username}: ${JSON.stringify(response.data || [], null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error fetching policies: ${error.message}` }],
                };
            }
        });
        // 4. Grant a policy to a user
        server.registerTool("grant_user_policy", {
            title: "Grant_User_Policy",
            description: "Attaches a specified IAM policy to a given user. Use carefully, as this increases the user's permissions. Returns success confirmation and policy details.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user to whom you want to grant a policy. Must match the IAM username exactly. Example: 'deploy-bot'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The Amazon Resource Name (ARN) of the IAM policy to attach. Must be valid and exist in your AWS account. Example: 'arn:aws:iam::aws:policy/AmazonS3FullAccess'. Required field."),
            }
        }, async ({ username, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/users/${username}/policies/attach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Granted policy ${policyArn} to ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error granting policy: ${error.message}` }],
                };
            }
        });
        // 5. Revoke a policy from a user
        server.registerTool("revoke_user_policy", {
            title: "Revoke_User_Policy",
            description: "Detaches a specified IAM policy from a user. Useful for reducing permissions or revoking unnecessary access. Returns confirmation of revocation.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user from whom you want to revoke a policy. Must match the IAM username exactly. Example: 'deploy-bot'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The Amazon Resource Name (ARN) of the IAM policy to revoke. Must exist and be attached to the user. Example: 'arn:aws:iam::aws:policy/AmazonS3FullAccess'. Required field."),
            },
        }, async ({ username, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/users/${username}/policies/detach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Revoked policy ${policyArn} from ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error revoking policy: ${error.message}` }],
                };
            }
        });
        // 6. Create a new IAM user
        server.registerTool("create_iam_user", {
            title: "Create_IAM_User",
            description: "Creates a new IAM user in the AWS account. Use carefully, as this creates a new user identity. Returns success confirmation and user details.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username for the new IAM user. Must be unique and follow AWS naming conventions. Example: 'new-deploy-bot'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("The path for the user. Must begin and end with a forward slash. Example: '/division_abc/subdivision_xyz/'. Optional field, defaults to '/'."),
            }
        }, async ({ username, path }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/users`, {
                    username,
                    path,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created user ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating user: ${error.message}` }],
                };
            }
        });
        // 7. Delete an IAM user
        server.registerTool("delete_iam_user", {
            title: "Delete_IAM_User",
            description: "Deletes an existing IAM user from the AWS account. Use carefully, as this permanently removes the user. User must have no attached policies or group memberships.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user to delete. Must match the IAM username exactly. Example: 'old-deploy-bot'. Required field."),
            }
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3001/users/${username}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted user ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting user: ${error.message}` }],
                };
            }
        });
        // 8. Enable console access for a user
        server.registerTool("enable_console_access", {
            title: "Enable_Console_Access",
            description: "Enables AWS console login access for a user by creating a login profile with password. Use carefully, as this allows the user to log into AWS console. Returns temporary password and login details.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user for whom to enable console access. Must match the IAM username exactly. Example: 'deploy-bot'. Required field."),
                passwordResetRequired: zod_1.z
                    .boolean()
                    .describe("Whether the user must change password on first login. Recommended for security. Defaults to true. Optional field."),
                customPassword: zod_1.z
                    .string()
                    .min(8, "Password must be at least 8 characters")
                    .describe("Custom password for the user. If not provided, a secure temporary password will be auto-generated. Must be at least 8 characters. Optional field."),
            }
        }, async ({ username, passwordResetRequired, customPassword }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/users/${username}/console-access`, {
                    passwordResetRequired,
                    customPassword,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Enabled console access for ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error enabling console access: ${error.message}` }],
                };
            }
        });
        // 9. Get console access info
        server.registerTool("get_console_access_info", {
            title: "Get_Console_Access_Info",
            description: "Retrieves console access information for a user. Shows if console login is enabled and login profile details. Does not return password for security.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user whose console access info to retrieve. Must match the IAM username exactly. Example: 'deploy-bot'. Required field."),
            }
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/users/${username}/console-access`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Console access info for ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting console access info: ${error.message}` }],
                };
            }
        });
        // 10. Disable console access for a user
        server.registerTool("disable_console_access", {
            title: "Disable_Console_Access",
            description: "Disables AWS console login access for a user by removing their login profile. Use carefully, as this prevents the user from logging into AWS console. Returns confirmation of removal.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user for whom to disable console access. Must match the IAM username exactly. Example: 'deploy-bot'. Required field."),
            }
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3001/users/${username}/console-access`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Disabled console access for ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error disabling console access: ${error.message}` }],
                };
            }
        });
        // ================= IAM ROLES TOOLS =================
        // 1. List all roles
        server.registerTool("list_roles", {
            title: "List_Roles",
            description: "Lists all IAM roles in the AWS account. Returns an array of role objects with details like role name, ARN, creation date, and assume role policy. Useful for discovering existing roles and their configurations.",
            inputSchema: {
                userid: zod_1.z.string()
            }
        }, async ({ userid }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/roles`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Found ${response.data.count} roles. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing roles: ${error.message}` }],
                };
            }
        });
        // 2. Get role details
        server.registerTool("get_role", {
            title: "Get_Role",
            description: "Retrieves detailed information about a specific IAM role including its ARN, assume role policy document, creation date, and description. Use this to inspect role configurations and trust policies.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to retrieve. Must match the role name exactly. Example: 'EC2-S3-Access-Role'. Required field."),
            }
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/roles/${roleName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Role details for ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting role: ${error.message}` }],
                };
            }
        });
        // 3. Create role
        server.registerTool("create_role", {
            title: "Create_Role",
            description: "Creates a new IAM role with the specified assume role policy document. The policy document defines which entities can assume this role. Use this to create service roles, cross-account roles, or user-assumable roles.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .max(64, "Role name too long")
                    .describe("The name for the new IAM role. Must be unique within the account. Example: 'LambdaExecutionRole'. Required field."),
                assumeRolePolicyDocument: zod_1.z
                    .string()
                    .min(1, "Assume role policy document is required")
                    .describe("JSON string defining the trust policy - who can assume this role. Example: '{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"lambda.amazonaws.com\"},\"Action\":\"sts:AssumeRole\"}]}'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("Path for the role (optional). Must begin and end with /. Example: '/service-roles/'. Defaults to '/'."),
                description: zod_1.z
                    .string()
                    .describe("Description of the role's purpose (optional). Example: 'Role for Lambda functions to access S3 buckets'."),
            }
        }, async ({ roleName, assumeRolePolicyDocument, path, description }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/roles`, {
                    roleName,
                    assumeRolePolicyDocument,
                    path,
                    description,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating role: ${error.message}` }],
                };
            }
        });
        // 4. Delete role
        server.registerTool("delete_role", {
            title: "Delete_Role",
            description: "Deletes an IAM role. The role must have no attached policies before deletion. Use with caution as this action cannot be undone and may break services that depend on this role.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to delete. Must match the role name exactly. Example: 'OldLambdaRole'. Required field."),
            }
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3001/roles/${roleName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting role: ${error.message}` }],
                };
            }
        });
        // 5. List role policies
        server.registerTool("list_role_policies", {
            title: "List_Role_Policies",
            description: "Lists all managed policies attached to a specific IAM role. Returns policy names, ARNs, and attachment dates. Use this to audit role permissions and understand what access the role has.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role whose policies to list. Must match the role name exactly. Example: 'EC2-Instance-Role'. Required field."),
            }
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/roles/${roleName}/policies`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Found ${response.data.count} policies attached to role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing role policies: ${error.message}` }],
                };
            }
        });
        // 6. Attach policy to role
        server.registerTool("attach_role_policy", {
            title: "Attach_Role_Policy",
            description: "Attaches a managed policy to an IAM role, granting the role the permissions defined in the policy. Use this to give roles access to AWS services and resources. The policy must already exist.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to attach the policy to. Must match the role name exactly. Example: 'LambdaExecutionRole'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to attach. Must be a valid AWS or customer-managed policy ARN. Example: 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole'. Required field."),
            }
        }, async ({ roleName, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/roles/${roleName}/policies/attach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Attached policy to role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error attaching policy to role: ${error.message}` }],
                };
            }
        });
        // 7. Detach policy from role
        server.registerTool("detach_role_policy", {
            title: "Detach_Role_Policy",
            description: "Detaches a managed policy from an IAM role, removing the permissions granted by that policy. Use this to reduce role permissions or clean up unused policy attachments. The role will lose access defined in the policy.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to detach the policy from. Must match the role name exactly. Example: 'LambdaExecutionRole'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to detach. Must be currently attached to the role. Example: 'arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess'. Required field."),
            }
        }, async ({ roleName, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/roles/${roleName}/policies/detach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Detached policy from role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error detaching policy from role: ${error.message}` }],
                };
            }
        });
        // ================= STS ASSUME ROLE TOOL =================
        // 8. Assume role
        server.registerTool("assume_role", {
            title: "Assume_Role",
            description: "Assumes an IAM role and returns temporary security credentials (access key, secret key, session token). Use this to obtain credentials with the role's permissions for temporary access. Credentials expire based on duration.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to assume. The current user/role must have permission to assume this role. Example: 'CrossAccountRole'. Required field."),
                roleSessionName: zod_1.z
                    .string()
                    .min(1, "Role session name is required")
                    .describe("A unique identifier for this session. Used in CloudTrail logs to track who assumed the role. Example: 'MyAppSession-20241201'. Required field."),
                durationSeconds: zod_1.z
                    .number()
                    .min(900, "Duration must be at least 15 minutes")
                    .max(43200, "Duration cannot exceed 12 hours")
                    .describe("How long the temporary credentials should be valid (in seconds). Minimum 900 (15 min), maximum 43200 (12 hours). Defaults to 3600 (1 hour)."),
            }
        }, async ({ roleName, roleSessionName, durationSeconds }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/roles/${roleName}/assume`, {
                    roleSessionName,
                    durationSeconds,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Successfully assumed role ${roleName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error assuming role: ${error.message}` }],
                };
            }
        });
        // ================= IAM GROUPS TOOLS =================
        // 9. List groups
        server.registerTool("list_groups", {
            title: "List_Groups",
            description: "Lists all IAM groups in the AWS account. Returns group details including name, ARN, path, and creation date. Use this to discover existing groups and their configurations for user organization.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/groups`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Found ${response.data.count} groups. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing groups: ${error.message}` }],
                };
            }
        });
        // 10. Get group details
        server.registerTool("get_group", {
            title: "Get_Group",
            description: "Retrieves detailed information about a specific IAM group including its properties and all users who are members of the group. Use this to inspect group membership and configurations.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to retrieve. Must match the group name exactly. Example: 'Developers'. Required field."),
            }
        }, async ({ groupName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/groups/${groupName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Group details for ${groupName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting group: ${error.message}` }],
                };
            }
        });
        // 11. Create group
        server.registerTool("create_group", {
            title: "Create_Group",
            description: "Creates a new IAM group. Groups are used to organize users and apply policies to multiple users at once. After creating a group, you can add users and attach policies to it.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .max(64, "Group name too long")
                    .describe("The name for the new IAM group. Must be unique within the account. Example: 'Developers'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("Path for the group (optional). Must begin and end with /. Example: '/teams/'. Defaults to '/'."),
            }
        }, async ({ groupName, path }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/groups`, {
                    groupName,
                    path,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating group: ${error.message}` }],
                };
            }
        });
        // 12. Delete group
        server.registerTool("delete_group", {
            title: "Delete_Group",
            description: "Deletes an IAM group. The group must be empty (no users) and have no attached policies before deletion. Use with caution as this action cannot be undone.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to delete. Must match the group name exactly. Example: 'OldDevTeam'. Required field."),
            }
        }, async ({ groupName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3001/groups/${groupName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting group: ${error.message}` }],
                };
            }
        });
        // 13. Add user to group
        server.registerTool("add_user_to_group", {
            title: "Add_User_To_Group",
            description: "Adds an IAM user to a group. The user will inherit all policies attached to the group. Use this to organize users and manage permissions efficiently through group membership.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to add the user to. Must match the group name exactly. Example: 'Developers'. Required field."),
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user to add to the group. Must match the IAM username exactly. Example: 'john.doe'. Required field."),
            }
        }, async ({ groupName, username }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/groups/${groupName}/add-user`, {
                    username,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Added user ${username} to group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error adding user to group: ${error.message}` }],
                };
            }
        });
        // 14. Remove user from group
        server.registerTool("remove_user_from_group", {
            title: "Remove_User_From_Group",
            description: "Removes an IAM user from a group. The user will lose access to any permissions granted through group policies. Use this to revoke group-based permissions from a user.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to remove the user from. Must match the group name exactly. Example: 'Developers'. Required field."),
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The username of the IAM user to remove from the group. Must match the IAM username exactly. Example: 'john.doe'. Required field."),
            }
        }, async ({ groupName, username }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/groups/${groupName}/remove-user`, {
                    username,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Removed user ${username} from group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error removing user from group: ${error.message}` }],
                };
            }
        });
        // 15. List group policies
        server.registerTool("list_group_policies", {
            title: "List_Group_Policies",
            description: "Lists all managed policies attached to a specific IAM group. Returns policy names, ARNs, and attachment dates. Use this to audit group permissions and understand what access group members have.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group whose policies to list. Must match the group name exactly. Example: 'Developers'. Required field."),
            }
        }, async ({ groupName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/groups/${groupName}/policies`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Found ${response.data.count} policies attached to group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing group policies: ${error.message}` }],
                };
            }
        });
        // 16. Attach policy to group
        server.registerTool("attach_group_policy", {
            title: "Attach_Group_Policy",
            description: "Attaches a managed policy to an IAM group, granting all group members the permissions defined in the policy. Use this to manage permissions for multiple users efficiently through group membership.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to attach the policy to. Must match the group name exactly. Example: 'Developers'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to attach. Must be a valid AWS or customer-managed policy ARN. Example: 'arn:aws:iam::aws:policy/PowerUserAccess'. Required field."),
            }
        }, async ({ groupName, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/groups/${groupName}/policies/attach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Attached policy to group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error attaching policy to group: ${error.message}` }],
                };
            }
        });
        // 17. Detach policy from group
        server.registerTool("detach_group_policy", {
            title: "Detach_Group_Policy",
            description: "Detaches a managed policy from an IAM group, removing the permissions granted by that policy from all group members. Use this to reduce group permissions or clean up unused policy attachments.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to detach the policy from. Must match the group name exactly. Example: 'Developers'. Required field."),
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to detach. Must be currently attached to the group. Example: 'arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess'. Required field."),
            }
        }, async ({ groupName, policyArn }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/groups/${groupName}/policies/detach`, {
                    policyArn,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Detached policy from group ${groupName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error detaching policy from group: ${error.message}` }],
                };
            }
        });
        // ================= IAM POLICIES TOOLS =================
        // 18. List policies
        server.registerTool("list_policies", {
            title: "List_Policies",
            description: "Lists all customer-managed IAM policies in the AWS account. Returns policy names, ARNs, descriptions, and creation dates. Does not include AWS-managed policies. Use this to discover existing custom policies.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3001/policies`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Found ${response.data.count} customer-managed policies. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing policies: ${error.message}` }],
                };
            }
        });
        // 19. Get policy details
        server.registerTool("get_policy", {
            title: "Get_Policy",
            description: "Retrieves detailed information about a specific IAM policy including its ARN, description, creation date, and metadata. Use this to inspect policy properties. Note: this does not return the policy document content.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to retrieve. Must be a valid policy ARN. Example: 'arn:aws:iam::123456789012:policy/MyCustomPolicy'. Required field."),
            }
        }, async ({ policyArn }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.get(`http://localhost:3001/policies/${encodedArn}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Policy details: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting policy: ${error.message}` }],
                };
            }
        });
        // 20. Create policy
        server.registerTool("create_policy", {
            title: "Create_Policy",
            description: "Creates a new custom IAM policy with the specified permissions document. Use this to define custom permissions that can be attached to users, groups, or roles. The policy document must be valid JSON.",
            inputSchema: {
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .max(128, "Policy name too long")
                    .describe("The name for the new IAM policy. Must be unique within the account. Example: 'S3BucketReadOnlyAccess'. Required field."),
                policyDocument: zod_1.z
                    .string()
                    .min(1, "Policy document is required")
                    .describe("JSON string defining the permissions. Must follow IAM policy syntax. Example: '{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"*\"}]}'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("Path for the policy (optional). Must begin and end with /. Example: '/custom-policies/'. Defaults to '/'."),
                description: zod_1.z
                    .string()
                    .describe("Description of the policy's purpose (optional). Example: 'Allows read-only access to S3 objects'."),
            }
        }, async ({ policyName, policyDocument, path, description }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3001/policies`, {
                    policyName,
                    policyDocument,
                    path,
                    description,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created policy ${policyName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating policy: ${error.message}` }],
                };
            }
        });
        // 21. Delete policy
        server.registerTool("delete_policy", {
            title: "Delete_Policy",
            description: "Deletes a custom IAM policy. The policy must not be attached to any users, groups, or roles before deletion. Use with caution as this action cannot be undone and may break services that depend on this policy.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .startsWith("arn:aws:iam::", "Must be a valid IAM policy ARN")
                    .describe("The ARN of the policy to delete. Must be a customer-managed policy ARN. Example: 'arn:aws:iam::123456789012:policy/MyOldPolicy'. Required field."),
            }
        }, async ({ policyArn }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.delete(`http://localhost:3001/policies/${encodedArn}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted policy. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting policy: ${error.message}` }],
                };
            }
        });
        // AutoShield Credential Rotation API Tools
        // Tools for AWS IAM credential rotation and management
        // 4. Rotate Single User Credentials Tool
        server.registerTool("rotate_user_credentials", {
            title: "Rotate_User_Credentials",
            description: "Rotates credentials (console password and/or access keys) for a single IAM user. Supports both console password rotation and access key rotation with various options.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The IAM username whose credentials should be rotated. Example: 'john.doe'. Required field."),
                rotateConsolePassword: zod_1.z
                    .boolean()
                    .describe("Whether to rotate the console password. Default: true. Example: true."),
                rotateAccessKeys: zod_1.z
                    .boolean()
                    .describe("Whether to rotate access keys. Default: false. Example: false."),
                forcePasswordReset: zod_1.z
                    .boolean()
                    .describe("Whether to force password reset on next login. Default: true. Example: true."),
                deleteOldKeys: zod_1.z
                    .boolean()
                    .describe("Whether to delete old access keys after creating new ones. Default: false. Example: false."),
                notifyUser: zod_1.z
                    .boolean()
                    .describe("Whether to send notification to user about credential changes. Default: false. Example: false."),
                dryRun: zod_1.z
                    .boolean()
                    .describe("Whether to perform a dry run without making actual changes. Default: false. Example: false."),
            }
        }, async ({ username, rotateConsolePassword, rotateAccessKeys, forcePasswordReset, deleteOldKeys, notifyUser, dryRun }) => {
            try {
                const requestBody = {};
                if (rotateConsolePassword !== undefined)
                    requestBody.rotateConsolePassword = rotateConsolePassword;
                if (rotateAccessKeys !== undefined)
                    requestBody.rotateAccessKeys = rotateAccessKeys;
                if (forcePasswordReset !== undefined)
                    requestBody.forcePasswordReset = forcePasswordReset;
                if (deleteOldKeys !== undefined)
                    requestBody.deleteOldKeys = deleteOldKeys;
                if (notifyUser !== undefined)
                    requestBody.notifyUser = notifyUser;
                if (dryRun !== undefined)
                    requestBody.dryRun = dryRun;
                const response = await axios_1.default.post(`http://localhost:3002/users/${username}/rotate-credentials`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Rotated credentials for ${username}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error rotating credentials: ${error.message}` }],
                };
            }
        });
        // 5. Bulk Credential Rotation Tool
        server.registerTool("bulk_rotate_credentials", {
            title: "Bulk_Rotate_Credentials",
            description: "Performs bulk credential rotation for multiple users or all users in the account. Supports batch processing with configurable delays and comprehensive rotation options.",
            inputSchema: {
                usernames: zod_1.z
                    .array(zod_1.z.string())
                    .describe("Array of specific usernames to rotate. If empty, all users will be processed. Example: ['john.doe', 'jane.smith']."),
                rotateConsolePasswords: zod_1.z
                    .boolean()
                    .describe("Whether to rotate console passwords for all users. Default: true. Example: true."),
                rotateAccessKeys: zod_1.z
                    .boolean()
                    .describe("Whether to rotate access keys for all users. Default: false. Example: false."),
                dryRun: zod_1.z
                    .boolean()
                    .describe("Whether to perform a dry run without making actual changes. Default: false. Example: false."),
                batchSize: zod_1.z
                    .number()
                    .min(1)
                    .max(20)
                    .describe("Number of users to process in each batch. Default: 5. Range: 1-20. Example: 5."),
                delayBetweenBatches: zod_1.z
                    .number()
                    .min(0)
                    .describe("Delay in milliseconds between processing batches. Default: 1000. Example: 2000."),
                forcePasswordReset: zod_1.z
                    .boolean()
                    .describe("Whether to force password reset on next login for console passwords. Default: true. Example: true."),
                generateNewPassword: zod_1.z
                    .boolean()
                    .describe("Whether to generate new AWS-compliant passwords. Default: true. Example: true."),
                notifyUser: zod_1.z
                    .boolean()
                    .describe("Whether to send notifications to users about credential changes. Default: false. Example: false."),
                deleteOldKeys: zod_1.z
                    .boolean()
                    .describe("Whether to delete old access keys after creating new ones. Default: false. Example: false."),
                maxKeysPerUser: zod_1.z
                    .number()
                    .min(1)
                    .max(2)
                    .describe("Maximum number of access keys per user. Default: 2. Range: 1-2. Example: 2."),
                keyRotationGracePeriod: zod_1.z
                    .number()
                    .min(0)
                    .describe("Grace period in milliseconds before deleting old keys. Default: 86400000 (24 hours). Example: 604800000."),
            }
        }, async ({ usernames, rotateConsolePasswords, rotateAccessKeys, dryRun, batchSize, delayBetweenBatches, forcePasswordReset, generateNewPassword, notifyUser, deleteOldKeys, maxKeysPerUser, keyRotationGracePeriod }) => {
            try {
                const requestBody = {};
                if (usernames !== undefined)
                    requestBody.usernames = usernames;
                if (rotateConsolePasswords !== undefined)
                    requestBody.rotateConsolePasswords = rotateConsolePasswords;
                if (rotateAccessKeys !== undefined)
                    requestBody.rotateAccessKeys = rotateAccessKeys;
                if (dryRun !== undefined)
                    requestBody.dryRun = dryRun;
                if (batchSize !== undefined)
                    requestBody.batchSize = batchSize;
                if (delayBetweenBatches !== undefined)
                    requestBody.delayBetweenBatches = delayBetweenBatches;
                // Console password options
                const consolePasswordOptions = {};
                if (forcePasswordReset !== undefined)
                    consolePasswordOptions.forcePasswordReset = forcePasswordReset;
                if (generateNewPassword !== undefined)
                    consolePasswordOptions.generateNewPassword = generateNewPassword;
                if (notifyUser !== undefined)
                    consolePasswordOptions.notifyUser = notifyUser;
                if (Object.keys(consolePasswordOptions).length > 0) {
                    requestBody.consolePasswordOptions = consolePasswordOptions;
                }
                // Access key options
                const accessKeyOptions = {};
                if (deleteOldKeys !== undefined)
                    accessKeyOptions.deleteOldKeys = deleteOldKeys;
                if (maxKeysPerUser !== undefined)
                    accessKeyOptions.maxKeysPerUser = maxKeysPerUser;
                if (keyRotationGracePeriod !== undefined)
                    accessKeyOptions.keyRotationGracePeriod = keyRotationGracePeriod;
                if (Object.keys(accessKeyOptions).length > 0) {
                    requestBody.accessKeyOptions = accessKeyOptions;
                }
                const response = await axios_1.default.post(`http://localhost:3002/credentials/bulk-rotate`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Bulk credential rotation completed. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error in bulk credential rotation: ${error.message}` }],
                };
            }
        });
        // 6. Scheduled Rotation Tool
        server.registerTool("scheduled_rotation", {
            title: "Scheduled_Rotation",
            description: "Triggers a scheduled credential rotation with predefined settings optimized for automated runs. Uses conservative settings suitable for production environments.",
            inputSchema: {
                userid: zod_1.z.string()
            }
        }, async ({ userid }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3002/credentials/scheduled-rotation`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Scheduled credential rotation completed. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error in scheduled rotation: ${error.message}` }],
                };
            }
        });
        // 7. Get Rotation History Tool
        server.registerTool("get_rotation_history", {
            title: "Get_Rotation_History",
            description: "Retrieves credential rotation history and status information. Note: This is currently a placeholder endpoint that would integrate with CloudTrail or database logs in a production system.",
            inputSchema: {
                userid: zod_1.z.string()
            }
        }, async ({ userid }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3002/credentials/rotation-history`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Rotation history retrieved. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting rotation history: ${error.message}` }],
                };
            }
        });
        // AWS Security Scanner MCP Tools
        // Based on the Express server endpoints for security scanning and remediation
        // ================= S3 BUCKET SECURITY TOOLS =================
        // 1. Scan Public S3 Buckets
        server.registerTool("scan_public_buckets", {
            title: "Scan_Public_Buckets",
            description: "Scans all S3 buckets in the AWS account to identify publicly accessible buckets that may pose security risks. Returns a list of buckets with their access configurations, ACLs, and bucket policies. This helps identify potential data exposure vulnerabilities where sensitive data might be accessible to unauthorized users.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this security scan"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post("http://localhost:4000/scan-bucket", {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Public bucket scan completed. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning public buckets: ${error.message}` }],
                };
            }
        });
        // 2. Remediate S3 Bucket Security
        server.registerTool("remediate_bucket_security", {
            title: "Remediate_Bucket_Security",
            description: "Automatically fixes security issues found in a specific S3 bucket by applying secure configurations. This includes removing public read/write access, updating bucket policies to deny public access, and configuring appropriate ACLs. Use this after scanning to automatically secure buckets that were identified as having public access vulnerabilities.",
            inputSchema: {
                bucketId: zod_1.z
                    .string()
                    .min(1, "Bucket ID is required")
                    .describe("The unique identifier or name of the S3 bucket to remediate. This should be the bucket ID returned from the scan results. Example: 'my-public-bucket-12345'. Required field."),
            },
        }, async ({ bucketId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/fix-bucket/${bucketId}`, {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Bucket security remediation completed for ${bucketId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error remediating bucket security: ${error.message}` }],
                };
            }
        });
        // 3. Validate S3 Bucket Security
        server.registerTool("validate_bucket_security", {
            title: "Validate_Bucket_Security",
            description: "Validates that security remediation was successful for a specific S3 bucket by re-checking its security configuration. Verifies that public access has been properly blocked, bucket policies are secure, and ACLs are appropriately configured. Use this after remediation to confirm that security issues have been resolved.",
            inputSchema: {
                bucketId: zod_1.z
                    .string()
                    .min(1, "Bucket ID is required")
                    .describe("The unique identifier or name of the S3 bucket to validate. This should be the same bucket ID that was previously remediated. Example: 'my-secured-bucket-12345'. Required field."),
            },
        }, async ({ bucketId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/validate-bucket/${bucketId}`, {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Bucket security validation completed for ${bucketId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error validating bucket security: ${error.message}` }],
                };
            }
        });
        // ================= SECURITY GROUP TOOLS =================
        // 4. Scan Open Security Groups
        server.registerTool("scan_open_security_groups", {
            title: "Scan_Open_Security_Groups",
            description: "Scans all EC2 security groups in the AWS account to identify groups with overly permissive rules that may pose security risks. Detects security groups allowing traffic from 0.0.0.0/0 (anywhere), unrestricted port ranges, or other dangerous configurations. Returns detailed information about risky rules including source IPs, port ranges, and protocols.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this security group scan"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post("http://localhost:4000/scan-sg", {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Security group scan completed. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning security groups: ${error.message}` }],
                };
            }
        });
        // 5. Remediate Security Group
        server.registerTool("remediate_security_group", {
            title: "Remediate_Security_Group",
            description: "Automatically fixes security issues in a specific security group by removing overly permissive rules and applying secure configurations. This includes removing rules that allow traffic from 0.0.0.0/0, restricting port ranges to only necessary ports, and ensuring proper protocol restrictions. Use this after scanning to secure risky security groups.",
            inputSchema: {
                securityGroupId: zod_1.z
                    .string()
                    .min(1, "Security Group ID is required")
                    .describe("The unique identifier of the security group to remediate. This should be the security group ID returned from the scan results. Example: 'sg-1234567890abcdef0'. Required field."),
            },
        }, async ({ securityGroupId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/fix-sg/${securityGroupId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Security group remediation completed for ${securityGroupId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error remediating security group: ${error.message}` }],
                };
            }
        });
        // 6. Validate Security Group
        server.registerTool("validate_security_group", {
            title: "Validate_Security_Group",
            description: "Validates that security remediation was successful for a specific security group by re-checking its rules and configurations. Verifies that overly permissive rules have been removed, port access is properly restricted, and security best practices are being followed. Use this after remediation to confirm security improvements.",
            inputSchema: {
                securityGroupId: zod_1.z
                    .string()
                    .min(1, "Security Group ID is required")
                    .describe("The unique identifier of the security group to validate. This should be the same security group ID that was previously remediated. Example: 'sg-1234567890abcdef0'. Required field."),
            },
        }, async ({ securityGroupId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/validate-sg/${securityGroupId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Security group validation completed for ${securityGroupId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error validating security group: ${error.message}` }],
                };
            }
        });
        // ================= IAM MFA SECURITY TOOLS =================
        // 7. Scan IAM Users Without MFA
        server.registerTool("scan_iam_users_without_mfa", {
            title: "Scan_IAM_Users_Without_MFA",
            description: "Scans all IAM users in the AWS account to identify users who do not have Multi-Factor Authentication (MFA) enabled. MFA provides an additional layer of security by requiring a second form of authentication beyond just a password. Returns a list of users without MFA devices configured, which represents a significant security risk for account compromise.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this IAM MFA security scan"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post("http://localhost:4000/scan-iam-mfa", {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM MFA scan completed. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning IAM users for MFA: ${error.message}` }],
                };
            }
        });
        // 8. Flag IAM User for MFA Remediation
        server.registerTool("flag_iam_user_mfa_remediation", {
            title: "Flag_IAM_User_MFA_Remediation",
            description: "Flags an IAM user for manual MFA remediation since MFA setup typically requires user interaction to configure their authentication device. This creates a remediation ticket or notification for the security team or user to manually enable MFA. The system cannot automatically configure MFA devices as this requires physical device setup by the user.",
            inputSchema: {
                userId: zod_1.z
                    .string()
                    .min(1, "User ID is required")
                    .describe("The unique identifier of the IAM user to flag for MFA remediation. This should be the user ID returned from the MFA scan results. Example: 'AIDACKCEVSQ6C2EXAMPLE'. Required field."),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/fix-iam-mfa/${userId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM user ${userId} flagged for MFA remediation. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error flagging user for MFA remediation: ${error.message}` }],
                };
            }
        });
        // 9. Validate IAM User MFA Status
        server.registerTool("validate_iam_user_mfa_status", {
            title: "Validate_IAM_User_MFA_Status",
            description: "Validates the current MFA status for a specific IAM user to check if MFA has been successfully enabled after remediation efforts. Verifies that the user has active MFA devices configured and that they are functional. Use this to confirm that manual MFA setup has been completed successfully.",
            inputSchema: {
                userId: zod_1.z
                    .string()
                    .min(1, "User ID is required")
                    .describe("The unique identifier of the IAM user to validate MFA status for. This should be the same user ID that was previously flagged for MFA remediation. Example: 'AIDACKCEVSQ6C2EXAMPLE'. Required field."),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/validate-iam-mfa/${userId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM MFA validation completed for user ${userId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error validating IAM user MFA status: ${error.message}` }],
                };
            }
        });
        // ================= CLOUDTRAIL SECURITY TOOLS =================
        // 10. Scan CloudTrail Configuration
        server.registerTool("scan_cloudtrail_configuration", {
            title: "Scan_CloudTrail_Configuration",
            description: "Scans AWS CloudTrail configurations across all regions to identify security issues and compliance gaps. CloudTrail provides audit logging for AWS API calls and is critical for security monitoring and compliance. Checks for trails that are disabled, not logging to secure locations, missing log file validation, or not covering all regions. Returns detailed information about each trail's configuration and security status.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this CloudTrail security scan"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post("http://localhost:4000/scan-cloudtrail", {}, {
                    timeout: 300000
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `CloudTrail scan completed. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning CloudTrail configuration: ${error.message}` }],
                };
            }
        });
        // 11. Remediate CloudTrail Issues
        server.registerTool("remediate_cloudtrail_issues", {
            title: "Remediate_CloudTrail_Issues",
            description: "Automatically fixes identified CloudTrail security and configuration issues. This includes enabling disabled trails, configuring multi-region logging, setting up log file validation, ensuring logs are stored in secure S3 buckets with appropriate access controls, and enabling necessary event types for comprehensive audit coverage. Critical for maintaining proper security auditing capabilities.",
            inputSchema: {
                trailId: zod_1.z
                    .string()
                    .min(1, "Trail ID is required")
                    .describe("The unique identifier or name of the CloudTrail trail to remediate. This should be the trail ID returned from the CloudTrail scan results. Example: 'MyCompanyAuditTrail'. Required field."),
            },
        }, async ({ trailId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/fix-cloudtrail/${trailId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `CloudTrail remediation completed for ${trailId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error remediating CloudTrail issues: ${error.message}` }],
                };
            }
        });
        // 12. Validate CloudTrail Configuration
        server.registerTool("validate_cloudtrail_configuration", {
            title: "Validate_CloudTrail_Configuration",
            description: "Validates that CloudTrail remediation was successful by re-checking the trail configuration and security settings. Verifies that the trail is active, logging to appropriate destinations, has log file validation enabled, covers all necessary regions and services, and meets security best practices. Use this after remediation to confirm audit logging is properly configured.",
            inputSchema: {
                trailId: zod_1.z
                    .string()
                    .min(1, "Trail ID is required")
                    .describe("The unique identifier or name of the CloudTrail trail to validate. This should be the same trail ID that was previously remediated. Example: 'MyCompanyAuditTrail'. Required field."),
            },
        }, async ({ trailId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:4000/validate-cloudtrail/${trailId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `CloudTrail validation completed for ${trailId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error validating CloudTrail configuration: ${error.message}` }],
                };
            }
        });
        // ================= IAM ADMIN ACCESS TOOLS =================
        // 13. Scan IAM Admin Users
        server.registerTool("scan_iam_admin_users", {
            title: "Scan_IAM_Admin_Users",
            description: "Scans all IAM users in the AWS account to identify users who have been granted AdministratorAccess or equivalent high-privilege policies. Administrative access represents the highest level of permissions and should be carefully controlled and monitored. Returns detailed information about users with admin privileges, their policy attachments, and last activity to help identify potentially unnecessary or risky admin access grants.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this IAM admin access scan"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.post("http://localhost:4000/scan-iam-admin");
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM admin access scan completed. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning IAM admin users: ${error.message}` }],
                };
            }
        });
        // 14. Remediate IAM Admin Access
        server.registerTool("remediate_iam_admin_access", {
            title: "Remediate_IAM_Admin_Access",
            description: "Remediates excessive IAM admin access by either flagging users for manual review or automatically downgrading their permissions to a less privileged role. When downgrade is enabled, removes AdministratorAccess policies and applies more restrictive permissions appropriate for the user's actual needs. This is critical for implementing the principle of least privilege and reducing attack surface.",
            inputSchema: {
                userId: zod_1.z
                    .string()
                    .min(1, "User ID is required")
                    .describe("The unique identifier of the IAM user with admin access to remediate. This should be the user ID returned from the admin access scan results. Example: 'AIDACKCEVSQ6C2EXAMPLE'. Required field."),
                downgrade: zod_1.z
                    .boolean()
                    .describe("Whether to automatically downgrade the user's permissions from admin to a less privileged role. If true, removes AdministratorAccess and applies restricted permissions. If false, flags for manual review only. Use with caution as this will immediately reduce the user's access level. Default: false."),
            },
        }, async ({ userId, downgrade }) => {
            try {
                const params = downgrade ? "?downgrade=true" : "";
                const response = await axios_1.default.post(`http://localhost:4000/fix-iam-admin/${userId}${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM admin access remediation completed for user ${userId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error remediating IAM admin access: ${error.message}` }],
                };
            }
        });
        // 15. Validate IAM Admin Access Remediation
        server.registerTool("validate_iam_admin_access_remediation", {
            title: "Validate_IAM_Admin_Access_Remediation",
            description: "Validates that IAM admin access remediation was successful by re-checking the user's current permissions and policy attachments. Verifies that AdministratorAccess policies have been removed if downgrade was performed, or confirms that the user has been properly flagged for manual review. Use this after remediation to ensure privilege reduction was effective.",
            inputSchema: {
                userId: zod_1.z
                    .string()
                    .min(1, "User ID is required")
                    .describe("The unique identifier of the IAM user to validate admin access remediation for. This should be the same user ID that was previously remediated. Example: 'AIDACKCEVSQ6C2EXAMPLE'. Required field."),
                downgrade: zod_1.z
                    .boolean()
                    .describe("Whether the previous remediation included an automatic downgrade of permissions. This should match the downgrade parameter used in the remediation step. If true, validates that admin permissions were removed. If false, validates that flagging was successful. Default: false."),
            },
        }, async ({ userId, downgrade }) => {
            try {
                const params = downgrade ? "?downgrade=true" : "";
                const response = await axios_1.default.post(`http://localhost:4000/validate-iam-admin/${userId}${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM admin access validation completed for user ${userId}. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error validating IAM admin access remediation: ${error.message}` }],
                };
            }
        });
        // ================= ACCESS KEY SECURITY TOOLS =================
        // 16. Scan Old Access Keys
        server.registerTool("scan_old_access_keys", {
            title: "Scan_Old_Access_Keys",
            description: "Scans all IAM users to identify access keys that are older than a specified number of days. Old access keys represent a security risk as they may have been compromised over time, forgotten about, or may be using outdated security standards. Regular rotation of access keys is a security best practice. Returns detailed information about aged keys including creation dates, last usage, and associated users.",
            inputSchema: {
                maxAgeDays: zod_1.z
                    .number()
                    .min(1)
                    .describe("The maximum age in days that access keys should be allowed to exist before being flagged as old. Keys older than this threshold will be identified as needing rotation. Common values are 90 days for high-security environments or 180 days for standard environments. Example: 90. Default: 90 if not specified."),
                userId: zod_1.z.string().describe("The user ID that requested this access key age scan"),
            },
        }, async ({ maxAgeDays, userId }) => {
            try {
                const params = maxAgeDays ? `?days=${maxAgeDays}` : "";
                const response = await axios_1.default.post(`http://localhost:4000/scan-access-keys${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access key age scan completed (max age: ${maxAgeDays || 90} days). Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error scanning old access keys: ${error.message}` }],
                };
            }
        });
        // ================= SCAN HISTORY TOOLS =================
        // 17. Get Scan Results History
        server.registerTool("get_scan_results_history", {
            title: "Get_Scan_Results_History",
            description: "Retrieves the complete history of all security scans that have been performed, including their results, timestamps, and current status. This provides a comprehensive audit trail of security scanning activities and allows tracking of security posture improvements over time. Results are sorted by creation date with the most recent scans first. Useful for compliance reporting and security trend analysis.",
            inputSchema: {
                userId: zod_1.z.string().describe("The user ID that requested this scan history retrieval"),
            },
        }, async ({ userId }) => {
            try {
                const response = await axios_1.default.get("http://localhost:4000/scans");
                return {
                    content: [
                        {
                            type: "text",
                            text: `Scan results history retrieved. Results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error retrieving scan results history: ${error.message}` }],
                };
            }
        });
        // ================= ACCESS KEYS MANAGEMENT =================
        server.registerTool("create_access_key", {
            title: "Create_Access_Key",
            description: "Creates a new access key for the specified IAM user. Access keys consist of an access key ID and secret access key, which are used to sign programmatic requests to AWS. Users can have a maximum of 2 access keys at a time. Use this when a user needs programmatic access to AWS services.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("Whether passwords must contain at least one uppercase character (A-Z). Optional field."),
                requireLowercaseCharacters: zod_1.z
                    .boolean()
                    .describe("Whether passwords must contain at least one lowercase character (a-z). Optional field."),
                allowUsersToChangePassword: zod_1.z
                    .boolean()
                    .describe("Whether users are allowed to change their own passwords. Optional field."),
                maxPasswordAge: zod_1.z
                    .number()
                    .describe("Maximum age of passwords in days before they expire. Must be between 1 and 1095 days. Optional field."),
                passwordReusePrevention: zod_1.z
                    .number()
                    .describe("Number of previous passwords that users are prevented from reusing. Must be between 1 and 24. Optional field."),
                hardExpiry: zod_1.z
                    .boolean()
                    .describe("Whether users are prevented from setting a new password after their password expires. Optional field."),
            },
        }, async ({ minimumPasswordLength, requireSymbols, requireNumbers, requireUppercaseCharacters, requireLowercaseCharacters, allowUsersToChangePassword, maxPasswordAge, passwordReusePrevention, hardExpiry }) => {
            try {
                const requestBody = {};
                if (minimumPasswordLength !== undefined)
                    requestBody.minimumPasswordLength = minimumPasswordLength;
                if (requireSymbols !== undefined)
                    requestBody.requireSymbols = requireSymbols;
                if (requireNumbers !== undefined)
                    requestBody.requireNumbers = requireNumbers;
                if (requireUppercaseCharacters !== undefined)
                    requestBody.requireUppercaseCharacters = requireUppercaseCharacters;
                if (requireLowercaseCharacters !== undefined)
                    requestBody.requireLowercaseCharacters = requireLowercaseCharacters;
                if (allowUsersToChangePassword !== undefined)
                    requestBody.allowUsersToChangePassword = allowUsersToChangePassword;
                if (maxPasswordAge !== undefined)
                    requestBody.maxPasswordAge = maxPasswordAge;
                if (passwordReusePrevention !== undefined)
                    requestBody.passwordReusePrevention = passwordReusePrevention;
                if (hardExpiry !== undefined)
                    requestBody.hardExpiry = hardExpiry;
                const response = await axios_1.default.put(`http://localhost:3005/account/password-policy`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Account password policy updated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error updating account password policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_account_password_policy", {
            title: "Delete_Account_Password_Policy",
            description: "Deletes the current password policy for the AWS account. After deletion, the account will revert to AWS default password requirements. This removes all custom password complexity, expiration, and reuse restrictions. Use with caution as it may weaken security.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/account/password-policy`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Account password policy deleted: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting account password policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= INSTANCE PROFILES =================
        server.registerTool("create_instance_profile", {
            title: "Create_Instance_Profile",
            description: "Creates a new instance profile that can be used to pass IAM role information to EC2 instances at launch time. Instance profiles act as containers for IAM roles and allow EC2 instances to assume roles without embedding credentials in the instance.",
            inputSchema: {
                instanceProfileName: zod_1.z
                    .string()
                    .min(1, "Instance profile name is required")
                    .describe("The name for the instance profile. Must be unique within the account. Example: 'EC2-S3-Access-Profile' or 'WebServerProfile'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("The path for the instance profile. Must start and end with '/'. Optional field, defaults to '/'."),
            },
        }, async ({ instanceProfileName, path }) => {
            try {
                const requestBody = { instanceProfileName };
                if (path)
                    requestBody.path = path;
                const response = await axios_1.default.post(`http://localhost:3005/instance-profiles`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Instance profile created: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating instance profile: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("list_instance_profiles", {
            title: "List_Instance_Profiles",
            description: "Lists all instance profiles in the AWS account. Instance profiles are used to pass role information to EC2 instances. Returns profile names, creation dates, and associated roles. Useful for auditing EC2 access patterns and role assignments.",
            inputSchema: {
                pathPrefix: zod_1.z
                    .string()
                    .describe("Path prefix to filter instance profiles. Only profiles with paths starting with this prefix will be returned. Optional field."),
                maxItems: zod_1.z
                    .number()
                    .describe("Maximum number of instance profiles to return in one request. Optional field."),
                marker: zod_1.z
                    .string()
                    .describe("Pagination marker from a previous request to continue listing. Optional field."),
            },
        }, async ({ pathPrefix, maxItems, marker }) => {
            try {
                const params = new URLSearchParams();
                if (pathPrefix)
                    params.append('pathPrefix', pathPrefix);
                if (maxItems)
                    params.append('maxItems', maxItems.toString());
                if (marker)
                    params.append('marker', marker);
                const queryString = params.toString();
                const url = `http://localhost:3005/instance-profiles${queryString ? '?' + queryString : ''}`;
                const response = await axios_1.default.get(url);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Instance profiles: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing instance profiles: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_instance_profile", {
            title: "Get_Instance_Profile",
            description: "Retrieves detailed information about a specific instance profile including its associated roles, creation date, and ARN. Shows which roles are available to EC2 instances using this profile.",
            inputSchema: {
                instanceProfileName: zod_1.z
                    .string()
                    .min(1, "Instance profile name is required")
                    .describe("The name of the instance profile to retrieve. Example: 'EC2-S3-Access-Profile'. Required field."),
            },
        }, async ({ instanceProfileName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/instance-profiles/${instanceProfileName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Instance profile ${instanceProfileName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting instance profile: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("add_role_to_instance_profile", {
            title: "Add_Role_To_Instance_Profile",
            description: "Adds an IAM role to an instance profile. Once added, EC2 instances launched with this profile will be able to assume the role and inherit its permissions. Each instance profile can contain only one role at a time.",
            inputSchema: {
                instanceProfileName: zod_1.z
                    .string()
                    .min(1, "Instance profile name is required")
                    .describe("The name of the instance profile to add the role to. Example: 'EC2-S3-Access-Profile'. Required field."),
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to add to the instance profile. Example: 'EC2-S3-Access-Role'. Required field."),
            },
        }, async ({ instanceProfileName, roleName }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3005/instance-profiles/${instanceProfileName}/roles`, {
                    roleName
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Role added to instance profile: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error adding role to instance profile: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("remove_role_from_instance_profile", {
            title: "Remove_Role_From_Instance_Profile",
            description: "Removes an IAM role from an instance profile. After removal, EC2 instances using this profile will no longer be able to assume the role or access its permissions. This immediately affects running instances using the profile.",
            inputSchema: {
                instanceProfileName: zod_1.z
                    .string()
                    .min(1, "Instance profile name is required")
                    .describe("The name of the instance profile to remove the role from. Example: 'EC2-S3-Access-Profile'. Required field."),
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to remove from the instance profile. Example: 'EC2-S3-Access-Role'. Required field."),
            },
        }, async ({ instanceProfileName, roleName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/instance-profiles/${instanceProfileName}/roles/${roleName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Role removed from instance profile: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error removing role from instance profile: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_instance_profile", {
            title: "Delete_Instance_Profile",
            description: "Permanently deletes an instance profile. The profile must not have any associated roles before deletion. Once deleted, EC2 instances cannot use this profile to assume roles. Existing instances using the profile may lose access to AWS services.",
            inputSchema: {
                instanceProfileName: zod_1.z
                    .string()
                    .min(1, "Instance profile name is required")
                    .describe("The name of the instance profile to delete. Must not have any associated roles. Example: 'UnusedProfile'. Required field."),
            },
        }, async ({ instanceProfileName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/instance-profiles/${instanceProfileName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Instance profile deleted: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting instance profile: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= SERVICE-LINKED ROLES =================
        server.registerTool("create_service_linked_role", {
            title: "Create_Service_Linked_Role",
            description: "Creates a service-linked role for the specified AWS service. Service-linked roles are predefined by AWS services and include all permissions that the service requires. They cannot be modified and are automatically managed by AWS.",
            inputSchema: {
                awsServiceName: zod_1.z
                    .string()
                    .min(1, "AWS service name is required")
                    .describe("The service that will use this role. Must be a valid AWS service name. Example: 'elasticloadbalancing.amazonaws.com' or 'autoscaling.amazonaws.com'. Required field."),
                description: zod_1.z
                    .string()
                    .describe("Description for the service-linked role. Optional field."),
                customSuffix: zod_1.z
                    .string()
                    .describe("Custom suffix to append to the role name to make it unique. Optional field."),
            },
        }, async ({ awsServiceName, description, customSuffix }) => {
            try {
                const requestBody = { awsServiceName };
                if (description)
                    requestBody.description = description;
                if (customSuffix)
                    requestBody.customSuffix = customSuffix;
                const response = await axios_1.default.post(`http://localhost:3005/service-linked-roles`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Service-linked role created: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating service-linked role: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_service_linked_role", {
            title: "Delete_Service_Linked_Role",
            description: "Initiates deletion of a service-linked role. AWS will check if the role is still being used by the service before allowing deletion. The deletion process may take time as AWS ensures no resources depend on the role.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the service-linked role to delete. Example: 'AWSServiceRoleForElasticLoadBalancing'. Required field."),
            },
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/service-linked-roles/${roleName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Service-linked role deletion initiated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting service-linked role: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= CREDENTIAL REPORTS =================
        server.registerTool("generate_credential_report", {
            title: "Generate_Credential_Report",
            description: "Initiates generation of a credential report for the AWS account. The report contains information about all IAM users, their access keys, passwords, MFA devices, and last usage times. Generation typically takes a few minutes to complete.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.post(`http://localhost:3005/credential-report/generate`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Credential report generation initiated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error generating credential report: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_credential_report", {
            title: "Get_Credential_Report",
            description: "Retrieves the most recent credential report for the AWS account. The report is in CSV format and contains detailed information about all IAM users including access key usage, password status, MFA devices, and last activity. Useful for security auditing and compliance.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/credential-report`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Credential report: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting credential report: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= POLICY SIMULATION =================
        server.registerTool("simulate_policy", {
            title: "Simulate_Policy",
            description: "Simulates IAM policy evaluation for specified actions and resources. This helps test policy effectiveness and debug permission issues before deploying policies. Shows whether actions would be allowed or denied based on the provided policies and conditions.",
            inputSchema: {
                policySourceArn: zod_1.z
                    .string()
                    .describe("The ARN of the principal (user, role, or group) whose policies to simulate. Optional if using policyInputList."),
                policyInputList: zod_1.z
                    .array(zod_1.z.string())
                    .describe("List of policy documents to simulate in JSON string format. Optional if using policySourceArn."),
                actionNames: zod_1.z
                    .array(zod_1.z.string().min(1, "Action name is required"))
                    .describe("List of AWS API actions to test. Example: ['s3:GetObject', 'ec2:DescribeInstances']. Required field."),
                resourceArns: zod_1.z
                    .array(zod_1.z.string())
                    .describe("List of resource ARNs to test the actions against. Example: ['arn:aws:s3:::mybucket/*']. Optional field."),
                contextEntries: zod_1.z
                    .array(zod_1.z.object({
                    contextKeyName: zod_1.z.string().min(1, "Context key name is required"),
                    contextKeyValues: zod_1.z.array(zod_1.z.string()),
                    contextKeyType: zod_1.z.string().describe("Context key type: string, stringList, numeric, numericList, boolean, booleanList, ip, ipList, binary, binaryList, date, or dateList. Optional field.")
                }))
                    .describe("List of context entries for condition evaluation. Used to simulate request context like IP address, time, etc. Optional field."),
            },
        }, async ({ policySourceArn, policyInputList, actionNames, resourceArns, contextEntries }) => {
            try {
                const requestBody = { actionNames };
                if (policySourceArn)
                    requestBody.policySourceArn = policySourceArn;
                if (policyInputList)
                    requestBody.policyInputList = policyInputList;
                if (resourceArns)
                    requestBody.resourceArns = resourceArns;
                if (contextEntries)
                    requestBody.contextEntries = contextEntries;
                const response = await axios_1.default.post(`http://localhost:3005/simulate-policy`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Policy simulation results: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error simulating policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= HEALTH CHECK =================
        server.registerTool("check_iam_api_health", {
            title: "Check_IAM_API_Health",
            description: "Performs a health check on the IAM Management API server. Verifies API connectivity, AWS credentials, and service availability. Returns server status, AWS account information, and region details. Use this to troubleshoot connectivity issues.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/health`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `IAM API Health Check: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error checking IAM API health: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= PASSWORD POLICY =================
        server.registerTool("get_account_password_policy", {
            title: "Get_Account_Password_Policy",
            description: "Retrieves the current password policy for the AWS account. The password policy defines requirements for IAM user passwords such as minimum length, character requirements, password expiration, and reuse restrictions. Useful for auditing security settings.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/account/password-policy`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Account password policy: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting account password policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("list_access_keys", {
            title: "List_Access_Keys",
            description: "Lists all access keys associated with the specified IAM user. Returns access key metadata including access key ID, status (Active/Inactive), and creation date. Useful for auditing user access keys and managing programmatic access.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user whose access keys to list. Example: 'john.doe' or 'api-user'. Required field."),
            },
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/users/${username}/access-keys`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access keys for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing access keys: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("update_access_key_status", {
            title: "Update_Access_Key_Status",
            description: "Updates the status of an existing access key to either Active or Inactive. Inactive access keys cannot be used to make API requests but are retained for potential reactivation. Use this to temporarily disable access without deleting the key permanently.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user who owns the access key. Example: 'john.doe'. Required field."),
                accessKeyId: zod_1.z
                    .string()
                    .min(1, "Access key ID is required")
                    .describe("The ID of the access key to update. This is the public part of the access key pair. Example: 'AKIAIOSFODNN7EXAMPLE'. Required field."),
                status: zod_1.z
                    .string()
                    .describe("The new status for the access key. Must be either 'Active' or 'Inactive'. Active keys can be used for API requests, Inactive keys cannot. Required field."),
            },
        }, async ({ username, accessKeyId, status }) => {
            try {
                const response = await axios_1.default.put(`http://localhost:3005/users/${username}/access-keys/${accessKeyId}/status`, {
                    status
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access key status updated for ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error updating access key status: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_access_key", {
            title: "Delete_Access_Key",
            description: "Permanently deletes an access key for the specified IAM user. This action cannot be undone. The access key will immediately stop working for all API requests. Use this when access keys are no longer needed or have been compromised.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user who owns the access key. Example: 'john.doe'. Required field."),
                accessKeyId: zod_1.z
                    .string()
                    .min(1, "Access key ID is required")
                    .describe("The ID of the access key to delete permanently. Example: 'AKIAIOSFODNN7EXAMPLE'. Required field."),
            },
        }, async ({ username, accessKeyId }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/users/${username}/access-keys/${accessKeyId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access key deleted for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting access key: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= INLINE POLICIES - USERS =================
        server.registerTool("list_user_inline_policies", {
            title: "List_User_Inline_Policies",
            description: "Lists all inline policies directly attached to the specified IAM user. Inline policies are policies that exist only on the entity they are attached to, unlike managed policies which can be shared across multiple entities. Useful for auditing user-specific permissions.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user whose inline policies to list. Example: 'john.doe' or 'developer-user'. Required field."),
            },
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/users/${username}/policies/inline`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policies for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing user inline policies: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_user_inline_policy", {
            title: "Get_User_Inline_Policy",
            description: "Retrieves the policy document for a specific inline policy attached to an IAM user. Returns the complete policy document in JSON format, showing all permissions, actions, resources, and conditions defined in the policy.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user who owns the inline policy. Example: 'john.doe'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to retrieve. Example: 'S3ReadOnlyAccess' or 'CustomDatabasePolicy'. Required field."),
            },
        }, async ({ username, policyName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/users/${username}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting user inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("create_update_user_inline_policy", {
            title: "Create_Update_User_Inline_Policy",
            description: "Creates a new inline policy or updates an existing inline policy for the specified IAM user. If the policy name already exists, it will be overwritten. The policy document must be valid JSON defining permissions, actions, resources, and conditions.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user to attach the inline policy to. Example: 'john.doe'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name for the inline policy. Must be unique within the user's inline policies. Example: 'S3ReadOnlyAccess'. Required field."),
                policyDocument: zod_1.z
                    .string()
                    .min(1, "Policy document is required")
                    .describe("The policy document in JSON string format. Must be valid IAM policy JSON containing Version, Statement, and other policy elements. Required field."),
            },
        }, async ({ username, policyName, policyDocument }) => {
            try {
                const response = await axios_1.default.put(`http://localhost:3005/users/${username}/policies/inline/${policyName}`, {
                    policyDocument
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} created/updated for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating/updating user inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_user_inline_policy", {
            title: "Delete_User_Inline_Policy",
            description: "Permanently deletes an inline policy from the specified IAM user. This action cannot be undone and will immediately remove all permissions granted by this policy. The user will lose access to any resources or actions that were only permitted by this policy.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user from whom to delete the inline policy. Example: 'john.doe'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to delete permanently. Example: 'OldS3Policy'. Required field."),
            },
        }, async ({ username, policyName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/users/${username}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} deleted from user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting user inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= INLINE POLICIES - ROLES =================
        server.registerTool("list_role_inline_policies", {
            title: "List_Role_Inline_Policies",
            description: "Lists all inline policies directly attached to the specified IAM role. Inline policies are role-specific and cannot be shared with other entities. Useful for auditing role permissions and understanding role-specific access grants.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role whose inline policies to list. Example: 'EC2-S3-Access-Role' or 'LambdaExecutionRole'. Required field."),
            },
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/roles/${roleName}/policies/inline`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policies for role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing role inline policies: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_role_inline_policy", {
            title: "Get_Role_Inline_Policy",
            description: "Retrieves the policy document for a specific inline policy attached to an IAM role. Returns the complete policy document showing all permissions, actions, resources, and conditions that the role can perform through this policy.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role that owns the inline policy. Example: 'EC2-S3-Access-Role'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to retrieve. Example: 'S3BucketAccess' or 'CloudWatchLogs'. Required field."),
            },
        }, async ({ roleName, policyName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/roles/${roleName}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} for role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting role inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("create_update_role_inline_policy", {
            title: "Create_Update_Role_Inline_Policy",
            description: "Creates a new inline policy or updates an existing inline policy for the specified IAM role. If the policy name already exists, it will be replaced. Use this to grant specific permissions that are unique to this role.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to attach the inline policy to. Example: 'EC2-S3-Access-Role'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name for the inline policy. Must be unique within the role's inline policies. Example: 'S3BucketAccess'. Required field."),
                policyDocument: zod_1.z
                    .string()
                    .min(1, "Policy document is required")
                    .describe("The policy document in JSON string format. Must be valid IAM policy JSON with proper syntax and structure. Required field."),
            },
        }, async ({ roleName, policyName, policyDocument }) => {
            try {
                const response = await axios_1.default.put(`http://localhost:3005/roles/${roleName}/policies/inline/${policyName}`, {
                    policyDocument
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} created/updated for role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating/updating role inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_role_inline_policy", {
            title: "Delete_Role_Inline_Policy",
            description: "Permanently deletes an inline policy from the specified IAM role. This action immediately removes the permissions granted by this policy. Any resources or actions that were only accessible through this policy will become inaccessible to the role.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role from which to delete the inline policy. Example: 'EC2-S3-Access-Role'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to delete permanently. Example: 'OldS3BucketPolicy'. Required field."),
            },
        }, async ({ roleName, policyName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/roles/${roleName}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} deleted from role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting role inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= INLINE POLICIES - GROUPS =================
        server.registerTool("list_group_inline_policies", {
            title: "List_Group_Inline_Policies",
            description: "Lists all inline policies directly attached to the specified IAM group. Group inline policies apply to all users who are members of the group. Useful for managing shared permissions across multiple users in a team or department.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group whose inline policies to list. Example: 'Developers' or 'Administrators'. Required field."),
            },
        }, async ({ groupName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/groups/${groupName}/policies/inline`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policies for group ${groupName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing group inline policies: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_group_inline_policy", {
            title: "Get_Group_Inline_Policy",
            description: "Retrieves the policy document for a specific inline policy attached to an IAM group. Shows the permissions that will be inherited by all users who are members of this group.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group that owns the inline policy. Example: 'Developers'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to retrieve. Example: 'DeveloperS3Access' or 'TeamPolicy'. Required field."),
            },
        }, async ({ groupName, policyName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/groups/${groupName}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} for group ${groupName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting group inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("create_update_group_inline_policy", {
            title: "Create_Update_Group_Inline_Policy",
            description: "Creates a new inline policy or updates an existing inline policy for the specified IAM group. All users who are members of this group will inherit the permissions defined in this policy. If the policy exists, it will be overwritten.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group to attach the inline policy to. Example: 'Developers'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name for the inline policy. Must be unique within the group's inline policies. Example: 'DeveloperS3Access'. Required field."),
                policyDocument: zod_1.z
                    .string()
                    .min(1, "Policy document is required")
                    .describe("The policy document in JSON string format. Must contain valid IAM policy syntax with Version and Statement elements. Required field."),
            },
        }, async ({ groupName, policyName, policyDocument }) => {
            try {
                const response = await axios_1.default.put(`http://localhost:3005/groups/${groupName}/policies/inline/${policyName}`, {
                    policyDocument
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} created/updated for group ${groupName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating/updating group inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_group_inline_policy", {
            title: "Delete_Group_Inline_Policy",
            description: "Permanently deletes an inline policy from the specified IAM group. This will immediately remove the permissions from all users who are members of this group. The action cannot be undone.",
            inputSchema: {
                groupName: zod_1.z
                    .string()
                    .min(1, "Group name is required")
                    .describe("The name of the IAM group from which to delete the inline policy. Example: 'Developers'. Required field."),
                policyName: zod_1.z
                    .string()
                    .min(1, "Policy name is required")
                    .describe("The name of the inline policy to delete permanently. Example: 'OldDeveloperPolicy'. Required field."),
            },
        }, async ({ groupName, policyName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3005/groups/${groupName}/policies/inline/${policyName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Inline policy ${policyName} deleted from group ${groupName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting group inline policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= POLICY VERSIONS & DOCUMENTS =================
        server.registerTool("list_policy_versions", {
            title: "List_Policy_Versions",
            description: "Lists all versions of a managed IAM policy. Each policy can have up to 5 versions, with one being the default active version. Useful for tracking policy changes over time and managing policy rollbacks.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The Amazon Resource Name (ARN) of the managed policy. Must start with 'arn:aws:iam::'. Example: 'arn:aws:iam::123456789012:policy/MyPolicy'. Required field."),
            },
        }, async ({ policyArn }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.get(`http://localhost:3005/policies/${encodedArn}/versions`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Policy versions for ${policyArn}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing policy versions: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_policy_version", {
            title: "Get_Policy_Version",
            description: "Retrieves the policy document for a specific version of a managed IAM policy. Returns the complete policy document showing the permissions that were defined in that particular version.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The ARN of the managed policy. Must be a valid IAM policy ARN. Example: 'arn:aws:iam::123456789012:policy/MyPolicy'. Required field."),
                versionId: zod_1.z
                    .string()
                    .min(1, "Version ID is required")
                    .describe("The version ID to set as default. Format is 'v1', 'v2', etc. Example: 'v2' to make version 2 the default. Required field."),
            },
        }, async ({ policyArn, versionId }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.put(`http://localhost:3005/policies/${encodedArn}/default-version`, {
                    versionId
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Default policy version set for ${policyArn}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error setting default policy version: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_policy_version", {
            title: "Delete_Policy_Version",
            description: "Permanently deletes a specific version of a managed IAM policy. You cannot delete the default version - you must first set a different version as default. This action cannot be undone. Use this to clean up old policy versions that are no longer needed.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The ARN of the managed policy. Example: 'arn:aws:iam::123456789012:policy/MyPolicy'. Required field."),
                versionId: zod_1.z
                    .string()
                    .min(1, "Version ID is required")
                    .describe("The version ID to delete. Cannot be the default version. Example: 'v3' to delete version 3. Required field."),
            },
        }, async ({ policyArn, versionId }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.delete(`http://localhost:3005/policies/${encodedArn}/versions/${versionId}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Policy version ${versionId} deleted from ${policyArn}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting policy version: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // ================= TRUST POLICY UPDATES =================
        server.registerTool("get_role_trust_policy", {
            title: "Get_Role_Trust_Policy",
            description: "Retrieves the trust policy (assume role policy) for the specified IAM role. The trust policy defines which entities can assume the role and under what conditions. This is different from permission policies which define what the role can do once assumed.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role whose trust policy to retrieve. Example: 'EC2-S3-Access-Role' or 'LambdaExecutionRole'. Required field."),
            },
        }, async ({ roleName }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/roles/${roleName}/trust-policy`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Trust policy for role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting role trust policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("update_role_trust_policy", {
            title: "Update_Role_Trust_Policy",
            description: "Updates the trust policy (assume role policy) for the specified IAM role. The trust policy controls which entities can assume the role. This immediately affects who can assume the role and should be done carefully as it impacts access control.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role whose trust policy to update. Example: 'EC2-S3-Access-Role'. Required field."),
                assumeRolePolicyDocument: zod_1.z
                    .string()
                    .min(1, "Trust policy document is required")
                    .describe("The new trust policy document in JSON string format. Must contain valid trust policy syntax with Principal, Action, and other trust policy elements. Required field."),
            },
        }, async ({ roleName, assumeRolePolicyDocument }) => {
            try {
                const response = await axios_1.default.put(`http://localhost:3005/roles/${roleName}/trust-policy`, {
                    assumeRolePolicyDocument
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Trust policy updated for role ${roleName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error updating role trust policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("update_role_properties", {
            title: "Update_Role_Properties",
            description: "Updates basic properties of an IAM role such as description and maximum session duration. The maximum session duration controls how long temporary credentials issued for this role remain valid. Use this to modify role metadata without changing permissions.",
            inputSchema: {
                roleName: zod_1.z
                    .string()
                    .min(1, "Role name is required")
                    .describe("The name of the IAM role to update. Example: 'EC2-S3-Access-Role'. Required field."),
                description: zod_1.z
                    .string()
                    .describe("New description for the role. Helps document the role's purpose. Optional field."),
                maxSessionDuration: zod_1.z
                    .number()
                    .describe("Maximum session duration in seconds for temporary credentials. Must be between 3600 (1 hour) and 43200 (12 hours). Optional field."),
            },
        }, async ({ roleName, description, maxSessionDuration }) => {
            try {
                const requestBody = {};
                if (description !== undefined)
                    requestBody.description = description;
                if (maxSessionDuration !== undefined)
                    requestBody.maxSessionDuration = maxSessionDuration;
                const response = await axios_1.default.put(`http://localhost:3005/roles/${roleName}`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Role ${roleName} properties updated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error updating role properties: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("create_virtual_mfa_device", {
            title: "Create_Virtual_MFA_Device",
            description: "Creates a new virtual Multi-Factor Authentication (MFA) device. Virtual MFA devices generate time-based one-time passwords (TOTP) and can be used with authenticator apps like Google Authenticator or Authy. Returns a QR code and secret key for setup.",
            inputSchema: {
                virtualMFADeviceName: zod_1.z
                    .string()
                    .min(1, "Virtual MFA device name is required")
                    .describe("The name for the virtual MFA device. Should be descriptive and unique. Example: 'john-doe-phone' or 'admin-backup-mfa'. Required field."),
                path: zod_1.z
                    .string()
                    .describe("The path for the virtual MFA device. Must start and end with '/'. Optional field, defaults to '/'."),
            },
        }, async ({ virtualMFADeviceName, path }) => {
            try {
                const requestBody = { virtualMFADeviceName };
                if (path)
                    requestBody.path = path;
                const response = await axios_1.default.post(`http://localhost:3005/mfa/virtual`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Virtual MFA device created: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating virtual MFA device: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("enable_user_mfa_device", {
            title: "Enable_User_MFA_Device",
            description: "Enables a Multi-Factor Authentication (MFA) device for an IAM user. Requires two consecutive authentication codes from the MFA device to prove the user has access to it. Once enabled, the user must provide MFA codes for certain operations.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user for whom to enable the MFA device. Example: 'john.doe'. Required field."),
                serialNumber: zod_1.z
                    .string()
                    .min(1, "Serial number is required")
                    .describe("The serial number of the MFA device to enable. For virtual devices, this is the ARN. Example: 'arn:aws:iam::123456789012:mfa/john-doe-phone'. Required field."),
                authenticationCode1: zod_1.z
                    .string()
                    .describe("The first authentication code from the MFA device. Must be exactly 6 digits from the current time window. Required field."),
                authenticationCode2: zod_1.z
                    .string()
                    .describe("The second authentication code from the MFA device. Must be exactly 6 digits from the next time window (usually 30 seconds later). Required field."),
            },
        }, async ({ username, serialNumber, authenticationCode1, authenticationCode2 }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3005/users/${username}/mfa/enable`, {
                    serialNumber,
                    authenticationCode1,
                    authenticationCode2
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `MFA device enabled for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error enabling MFA device: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("list_user_mfa_devices", {
            title: "List_User_MFA_Devices",
            description: "Lists all Multi-Factor Authentication (MFA) devices associated with the specified IAM user. Shows device serial numbers, enable dates, and device status. Useful for auditing MFA usage and managing user authentication requirements.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user whose MFA devices to list. Example: 'john.doe'. Required field."),
            },
        }, async ({ username }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3005/users/${username}/mfa`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `MFA devices for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing user MFA devices: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("deactivate_user_mfa_device", {
            title: "Deactivate_User_MFA_Device",
            description: "Deactivates an MFA device for the specified IAM user. The device will no longer be required for authentication, but it remains associated with the user and can be reactivated. Use this when temporarily disabling MFA or troubleshooting device issues.",
            inputSchema: {
                username: zod_1.z
                    .string()
                    .min(1, "Username is required")
                    .describe("The name of the IAM user whose MFA device to deactivate. Example: 'john.doe'. Required field."),
                serialNumber: zod_1.z
                    .string()
                    .min(1, "Serial number is required")
                    .describe("The serial number of the MFA device to deactivate. Example: 'arn:aws:iam::123456789012:mfa/john-doe-phone'. Required field."),
            },
        }, async ({ username, serialNumber }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3005/users/${username}/mfa/deactivate`, {
                    serialNumber
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `MFA device deactivated for user ${username}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deactivating MFA device: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("delete_virtual_mfa_device", {
            title: "Delete_Virtual_MFA_Device",
            description: "Permanently deletes a virtual MFA device. The device must not be assigned to any user before deletion. Once deleted, the device cannot be recovered and a new device must be created if MFA is needed again. Use this to clean up unused MFA devices.",
            inputSchema: {
                serialNumber: zod_1.z
                    .string()
                    .min(1, "Serial number is required")
                    .describe("The serial number of the virtual MFA device to delete. Must not be assigned to any user. Example: 'arn:aws:iam::123456789012:mfa/unused-mfa-device'. Required field."),
            },
        }, async ({ serialNumber }) => {
            try {
                const encodedSerial = encodeURIComponent(serialNumber);
                const response = await axios_1.default.delete(`http://localhost:3005/mfa/virtual/${encodedSerial}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Virtual MFA device deleted: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting virtual MFA device: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_current_policy_document", {
            title: "Get_Current_Policy_Document",
            description: "Retrieves the policy document for the default (currently active) version of a managed IAM policy. This is the version that is currently being used for access control decisions.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The ARN of the managed policy whose current document to retrieve. Example: 'arn:aws:iam::123456789012:policy/MyPolicy'. Required field."),
            },
        }, async ({ policyArn }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.get(`http://localhost:3005/policies/${encodedArn}/document`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Current policy document for ${policyArn}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting current policy document: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("create_policy_version", {
            title: "Create_Policy_Version",
            description: "Creates a new version of an existing managed IAM policy. You can optionally set the new version as the default active version. Each policy can have up to 5 versions. Use this to update policy permissions while maintaining version history.",
            inputSchema: {
                policyArn: zod_1.z
                    .string()
                    .min(1, "Policy ARN is required")
                    .describe("The ARN of the managed policy to create a new version for. Example: 'arn:aws:iam::123456789012:policy/MyPolicy'. Required field."),
                policyDocument: zod_1.z
                    .string()
                    .min(1, "Policy document is required")
                    .describe("The new policy document in JSON string format. Must be valid IAM policy JSON. Required field."),
                setAsDefault: zod_1.z
                    .boolean()
                    .describe("Whether to set this new version as the default active version. If true, this version will immediately become active. If false, it will be created but not activated. Optional field, defaults to false."),
            },
        }, async ({ policyArn, policyDocument, setAsDefault }) => {
            try {
                const encodedArn = encodeURIComponent(policyArn);
                const response = await axios_1.default.post(`http://localhost:3005/policies/${encodedArn}/versions`, {
                    policyDocument,
                    setAsDefault
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `New policy version created for ${policyArn}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating policy version: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("update_account_password_policy", {
            title: "Update_Account_Password_Policy",
            description: "Updates the password policy for the AWS account. This policy applies to all IAM users in the account and defines password requirements including length, complexity, expiration, and reuse rules. Use this to enforce security standards across the organization.",
            inputSchema: {
                minimumPasswordLength: zod_1.z
                    .number()
                    .describe("Minimum number of characters required in passwords. Must be between 6 and 128. Optional field."),
                requireSymbols: zod_1.z
                    .boolean()
                    .describe("Whether passwords must contain at least one symbol character (!@#$%^&*). Optional field."),
                requireNumbers: zod_1.z
                    .boolean()
                    .describe("Whether passwords must contain at least one numeric character (0-9). Optional field."),
                requireUppercaseCharacters: zod_1.z
                    .boolean()
                    .describe("Whether passwords must contain at least one uppercase character (A-Z). Optional field."),
                requireLowercaseCharacters: zod_1.z
                    .boolean()
                    .describe("Whether passwords must contain at least one lowercase character (a-z). Optional field."),
                allowUsersToChangePassword: zod_1.z
                    .boolean()
                    .describe("Whether users are allowed to change their own passwords. Optional field."),
                maxPasswordAge: zod_1.z
                    .number()
                    .describe("Maximum age of passwords in days before they expire. Must be between 1 and 1095 days. Optional field."),
                passwordReusePrevention: zod_1.z
                    .number()
                    .describe("Number of previous passwords that users are prevented from reusing. Must be between 1 and 24. Optional field."),
                hardExpiry: zod_1.z
                    .boolean()
                    .describe("Whether users are prevented from setting a new password after their password expires. Optional field."),
            },
        }, async ({ minimumPasswordLength, requireSymbols, requireNumbers, requireUppercaseCharacters, requireLowercaseCharacters, allowUsersToChangePassword, maxPasswordAge, passwordReusePrevention, hardExpiry }) => {
            try {
                const requestBody = {};
                if (minimumPasswordLength !== undefined)
                    requestBody.minimumPasswordLength = minimumPasswordLength;
                if (requireSymbols !== undefined)
                    requestBody.requireSymbols = requireSymbols;
                if (requireNumbers !== undefined)
                    requestBody.requireNumbers = requireNumbers;
                if (requireUppercaseCharacters !== undefined)
                    requestBody.requireUppercaseCharacters = requireUppercaseCharacters;
                if (requireLowercaseCharacters !== undefined)
                    requestBody.requireLowercaseCharacters = requireLowercaseCharacters;
                if (allowUsersToChangePassword !== undefined)
                    requestBody.allowUsersToChangePassword = allowUsersToChangePassword;
                if (maxPasswordAge !== undefined)
                    requestBody.maxPasswordAge = maxPasswordAge;
                if (passwordReusePrevention !== undefined)
                    requestBody.passwordReusePrevention = passwordReusePrevention;
                if (hardExpiry !== undefined)
                    requestBody.hardExpiry = hardExpiry;
                const response = await axios_1.default.put(`http://localhost:3005/account/password-policy`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Account password policy updated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error updating account password policy: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // AWS Services Tools - MCP Tool Definitions
        // Use these with your MCP server setup
        // ==================== S3 TOOLS ====================
        // 1. List S3 Buckets
        server.registerTool("list_s3_buckets", {
            title: "List_S3_Buckets",
            description: "Lists all S3 buckets in your AWS account with their creation dates.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/s3/buckets`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `S3 Buckets: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing S3 buckets: ${error.message}` }],
                };
            }
        });
        // 2. Create S3 Bucket
        server.registerTool("create_s3_bucket", {
            title: "Create_S3_Bucket",
            description: "Creates a new S3 bucket with the specified name. Bucket names must be globally unique.",
            inputSchema: {
                bucketName: zod_1.z
                    .string()
                    .min(1, "Bucket name is required")
                    .describe("The name for the new S3 bucket. Must be globally unique and follow S3 naming conventions. Required field."),
            }
        }, async ({ bucketName }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/s3/buckets`, {
                    bucketName,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created S3 bucket ${bucketName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating S3 bucket: ${error.message}` }],
                };
            }
        });
        // 3. Delete S3 Bucket
        server.registerTool("delete_s3_bucket", {
            title: "Delete_S3_Bucket",
            description: "Deletes an S3 bucket. The bucket must be empty before deletion.",
            inputSchema: {
                bucketName: zod_1.z
                    .string()
                    .min(1, "Bucket name is required")
                    .describe("The name of the S3 bucket to delete. Required field."),
            }
        }, async ({ bucketName }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3007/s3/buckets/${bucketName}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted S3 bucket ${bucketName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting S3 bucket: ${error.message}` }],
                };
            }
        });
        // 4. List S3 Objects
        server.registerTool("list_s3_objects", {
            title: "List_S3_Objects",
            description: "Lists objects in an S3 bucket with optional prefix filtering.",
            inputSchema: {
                bucketName: zod_1.z
                    .string()
                    .min(1, "Bucket name is required")
                    .describe("The name of the S3 bucket to list objects from. Required field."),
                prefix: zod_1.z
                    .string()
                    .describe("Optional prefix to filter objects. Only objects with keys starting with this prefix will be returned."),
                maxKeys: zod_1.z
                    .string()
                    .describe("Optional maximum number of keys to return. Must be a number as string."),
            }
        }, async ({ bucketName, prefix, maxKeys }) => {
            try {
                const params = new URLSearchParams();
                if (prefix)
                    params.append('prefix', prefix);
                if (maxKeys)
                    params.append('maxKeys', maxKeys);
                const response = await axios_1.default.get(`http://localhost:3007/s3/buckets/${bucketName}/objects?${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Objects in ${bucketName}: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing S3 objects: ${error.message}` }],
                };
            }
        });
        // 5. Upload S3 Object
        server.registerTool("upload_s3_object", {
            title: "Upload_S3_Object",
            description: "Uploads content to an S3 bucket as an object with the specified key.",
            inputSchema: {
                bucketName: zod_1.z
                    .string()
                    .min(1, "Bucket name is required")
                    .describe("The name of the S3 bucket to upload to. Required field."),
                key: zod_1.z
                    .string()
                    .min(1, "Object key is required")
                    .describe("The key (filename/path) for the object in S3. Required field."),
                content: zod_1.z
                    .string()
                    .min(1, "Content is required")
                    .describe("The content to upload to S3. Required field."),
                contentType: zod_1.z
                    .string()
                    .describe("Optional content type (MIME type) for the object. Defaults to 'text/plain'."),
            }
        }, async ({ bucketName, key, content, contentType }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/s3/buckets/${bucketName}/objects`, {
                    key,
                    content,
                    contentType,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Uploaded object ${key} to ${bucketName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error uploading S3 object: ${error.message}` }],
                };
            }
        });
        // 6. Delete S3 Object
        server.registerTool("delete_s3_object", {
            title: "Delete_S3_Object",
            description: "Deletes an object from an S3 bucket.",
            inputSchema: {
                bucketName: zod_1.z
                    .string()
                    .min(1, "Bucket name is required")
                    .describe("The name of the S3 bucket containing the object. Required field."),
                key: zod_1.z
                    .string()
                    .min(1, "Object key is required")
                    .describe("The key (filename/path) of the object to delete. Required field."),
            }
        }, async ({ bucketName, key }) => {
            try {
                const response = await axios_1.default.delete(`http://localhost:3007/s3/buckets/${bucketName}/objects/${key}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted object ${key} from ${bucketName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error deleting S3 object: ${error.message}` }],
                };
            }
        });
        // ==================== EC2 TOOLS ====================
        // 7. List EC2 Instances
        server.registerTool("list_ec2_instances", {
            title: "List_EC2_Instances",
            description: "Lists all EC2 instances in your AWS account with their details including state, IPs, and metadata.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/ec2/instances`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `EC2 Instances: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing EC2 instances: ${error.message}` }],
                };
            }
        });
        // 8. Start EC2 Instance
        server.registerTool("start_ec2_instance", {
            title: "Start_EC2_Instance",
            description: "Starts a stopped EC2 instance.",
            inputSchema: {
                instanceId: zod_1.z
                    .string()
                    .min(1, "Instance ID is required")
                    .describe("The EC2 instance ID to start (e.g., 'i-1234567890abcdef0'). Required field."),
            }
        }, async ({ instanceId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ec2/instances/${instanceId}/start`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Started EC2 instance ${instanceId}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error starting EC2 instance: ${error.message}` }],
                };
            }
        });
        // 9. Stop EC2 Instance
        server.registerTool("stop_ec2_instance", {
            title: "Stop_EC2_Instance",
            description: "Stops a running EC2 instance.",
            inputSchema: {
                instanceId: zod_1.z
                    .string()
                    .min(1, "Instance ID is required")
                    .describe("The EC2 instance ID to stop (e.g., 'i-1234567890abcdef0'). Required field."),
            }
        }, async ({ instanceId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ec2/instances/${instanceId}/stop`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Stopped EC2 instance ${instanceId}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error stopping EC2 instance: ${error.message}` }],
                };
            }
        });
        // 10. Reboot EC2 Instance
        server.registerTool("reboot_ec2_instance", {
            title: "Reboot_EC2_Instance",
            description: "Reboots a running EC2 instance.",
            inputSchema: {
                instanceId: zod_1.z
                    .string()
                    .min(1, "Instance ID is required")
                    .describe("The EC2 instance ID to reboot (e.g., 'i-1234567890abcdef0'). Required field."),
            }
        }, async ({ instanceId }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ec2/instances/${instanceId}/reboot`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Rebooted EC2 instance ${instanceId}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error rebooting EC2 instance: ${error.message}` }],
                };
            }
        });
        // ==================== RDS TOOLS ====================
        // 11. List RDS Instances
        server.registerTool("list_rds_instances", {
            title: "List_RDS_Instances",
            description: "Lists all RDS database instances in your AWS account with their configuration and status.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/rds/instances`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `RDS Instances: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing RDS instances: ${error.message}` }],
                };
            }
        });
        // 12. Start RDS Instance
        server.registerTool("start_rds_instance", {
            title: "Start_RDS_Instance",
            description: "Starts a stopped RDS database instance.",
            inputSchema: {
                dbInstanceIdentifier: zod_1.z
                    .string()
                    .min(1, "DB Instance identifier is required")
                    .describe("The RDS database instance identifier to start. Required field."),
            }
        }, async ({ dbInstanceIdentifier }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/rds/instances/${dbInstanceIdentifier}/start`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Started RDS instance ${dbInstanceIdentifier}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error starting RDS instance: ${error.message}` }],
                };
            }
        });
        // 13. Stop RDS Instance
        server.registerTool("stop_rds_instance", {
            title: "Stop_RDS_Instance",
            description: "Stops a running RDS database instance.",
            inputSchema: {
                dbInstanceIdentifier: zod_1.z
                    .string()
                    .min(1, "DB Instance identifier is required")
                    .describe("The RDS database instance identifier to stop. Required field."),
            }
        }, async ({ dbInstanceIdentifier }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/rds/instances/${dbInstanceIdentifier}/stop`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Stopped RDS instance ${dbInstanceIdentifier}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error stopping RDS instance: ${error.message}` }],
                };
            }
        });
        // 14. Create RDS Snapshot
        server.registerTool("create_rds_snapshot", {
            title: "Create_RDS_Snapshot",
            description: "Creates a snapshot of an RDS database instance for backup purposes.",
            inputSchema: {
                dbInstanceIdentifier: zod_1.z
                    .string()
                    .min(1, "DB Instance identifier is required")
                    .describe("The RDS database instance identifier to create a snapshot from. Required field."),
                snapshotIdentifier: zod_1.z
                    .string()
                    .describe("Optional custom identifier for the snapshot. If not provided, a timestamp-based identifier will be used."),
            }
        }, async ({ dbInstanceIdentifier, snapshotIdentifier }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/rds/instances/${dbInstanceIdentifier}/snapshot`, {
                    snapshotIdentifier,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created RDS snapshot for ${dbInstanceIdentifier}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating RDS snapshot: ${error.message}` }],
                };
            }
        });
        // ==================== LAMBDA TOOLS ====================
        // 15. List Lambda Functions
        server.registerTool("list_lambda_functions", {
            title: "List_Lambda_Functions",
            description: "Lists all Lambda functions in your AWS account with their configuration details.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/lambda/functions`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Lambda Functions: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing Lambda functions: ${error.message}` }],
                };
            }
        });
        // 16. Invoke Lambda Function
        server.registerTool("invoke_lambda_function", {
            title: "Invoke_Lambda_Function",
            description: "Invokes a Lambda function with optional payload and returns the response.",
            inputSchema: {
                functionName: zod_1.z
                    .string()
                    .min(1, "Function name is required")
                    .describe("The name of the Lambda function to invoke. Required field."),
                payload: zod_1.z
                    .string()
                    .describe("Optional JSON payload to send to the function. Must be a valid JSON string."),
                invocationType: zod_1.z
                    .string()
                    .describe("Optional invocation type. Common values: 'RequestResponse' (synchronous), 'Event' (asynchronous). Defaults to 'RequestResponse'."),
            }
        }, async ({ functionName, payload, invocationType }) => {
            try {
                const requestData = {};
                if (payload)
                    requestData.payload = JSON.parse(payload);
                if (invocationType)
                    requestData.invocationType = invocationType;
                const response = await axios_1.default.post(`http://localhost:3007/lambda/functions/${functionName}/invoke`, requestData);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Invoked Lambda function ${functionName}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error invoking Lambda function: ${error.message}` }],
                };
            }
        });
        // ==================== SES TOOLS ====================
        // 17. Send Email
        server.registerTool("send_email_ses", {
            title: "Send_Email_SES",
            description: "Sends an email using Amazon SES to one or more recipients.",
            inputSchema: {
                from: zod_1.z
                    .string()
                    .min(1, "From email is required")
                    .describe("The sender's email address. Must be verified in SES. Required field."),
                to: zod_1.z
                    .string()
                    .min(1, "To emails are required")
                    .describe("Comma-separated list of recipient email addresses. Required field."),
                subject: zod_1.z
                    .string()
                    .min(1, "Subject is required")
                    .describe("The email subject line. Required field."),
                body: zod_1.z
                    .string()
                    .min(1, "Email body is required")
                    .describe("The email body content (plain text). Required field."),
            }
        }, async ({ from, to, subject, body }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ses/send-email`, {
                    from,
                    to: to.split(',').map(email => email.trim()),
                    subject,
                    body,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Email sent successfully. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error sending email: ${error.message}` }],
                };
            }
        });
        // 18. List SES Identities
        server.registerTool("list_ses_identities", {
            title: "List_SES_Identities",
            description: "Lists all verified email addresses and domains in Amazon SES.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/ses/identities`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `SES Identities: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing SES identities: ${error.message}` }],
                };
            }
        });
        // ==================== SNS TOOLS ====================
        // 19. List SNS Topics
        server.registerTool("list_sns_topics", {
            title: "List_SNS_Topics",
            description: "Lists all SNS topics in your AWS account.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/sns/topics`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `SNS Topics: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing SNS topics: ${error.message}` }],
                };
            }
        });
        // 20. Create SNS Topic
        server.registerTool("create_sns_topic", {
            title: "Create_SNS_Topic",
            description: "Creates a new SNS topic for publishing messages.",
            inputSchema: {
                name: zod_1.z
                    .string()
                    .min(1, "Topic name is required")
                    .describe("The name for the new SNS topic. Required field."),
                displayName: zod_1.z
                    .string()
                    .describe("Optional display name for the topic."),
            }
        }, async ({ name, displayName }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/sns/topics`, {
                    name,
                    displayName,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created SNS topic ${name}. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error creating SNS topic: ${error.message}` }],
                };
            }
        });
        // 21. Publish to SNS Topic
        server.registerTool("publish_sns_message", {
            title: "Publish_SNS_Message",
            description: "Publishes a message to an SNS topic, which will be delivered to all subscribers.",
            inputSchema: {
                topicArn: zod_1.z
                    .string()
                    .min(1, "Topic ARN is required")
                    .describe("The ARN of the SNS topic to publish to. Required field."),
                message: zod_1.z
                    .string()
                    .min(1, "Message is required")
                    .describe("The message content to publish. Required field."),
                subject: zod_1.z
                    .string()
                    .describe("Optional subject line for the message."),
            }
        }, async ({ topicArn, message, subject }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/sns/topics/${encodeURIComponent(topicArn)}/publish`, {
                    message,
                    subject,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Published message to SNS topic. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error publishing SNS message: ${error.message}` }],
                };
            }
        });
        // ==================== CLOUDWATCH TOOLS ====================
        // 22. List CloudWatch Metrics
        server.registerTool("list_cloudwatch_metrics", {
            title: "List_CloudWatch_Metrics",
            description: "Lists CloudWatch metrics, optionally filtered by namespace.",
            inputSchema: {
                namespace: zod_1.z
                    .string()
                    .describe("Optional namespace to filter metrics (e.g., 'AWS/EC2', 'AWS/RDS', 'AWS/Lambda')."),
            }
        }, async ({ namespace }) => {
            try {
                const params = namespace ? `?namespace=${encodeURIComponent(namespace)}` : '';
                const response = await axios_1.default.get(`http://localhost:3007/cloudwatch/metrics${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `CloudWatch Metrics: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing CloudWatch metrics: ${error.message}` }],
                };
            }
        });
        // 23. List CloudWatch Alarms
        server.registerTool("list_cloudwatch_alarms", {
            title: "List_CloudWatch_Alarms",
            description: "Lists all CloudWatch alarms in your AWS account with their current state and configuration.",
            inputSchema: {}
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/cloudwatch/alarms`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `CloudWatch Alarms: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error listing CloudWatch alarms: ${error.message}` }],
                };
            }
        });
        // SES Email Verification Tools
        // Add these to your server tool registrations
        server.registerTool("verify_email_identity", {
            title: "Verify_Email_Identity",
            description: "Sends a verification email to the specified email address. The recipient must click the verification link in the email to verify the identity for SES usage.",
            inputSchema: {
                email: zod_1.z
                    .string()
                    .email("Valid email address is required")
                    .describe("The email address to verify for SES usage. A verification email will be sent to this address. Required field."),
            },
        }, async ({ email }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ses/verify-email`, {
                    email,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Email verification sent: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error sending email verification: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("check_email_verification_status", {
            title: "Check_Email_Verification_Status",
            description: "Checks whether an email address has been verified for SES usage. Returns verification status for the specified email.",
            inputSchema: {
                email: zod_1.z
                    .string()
                    .email("Valid email address is required")
                    .describe("The email address to check verification status for. Required field."),
            },
        }, async ({ email }) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3007/ses/verification-status/${encodeURIComponent(email)}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Email verification status: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error checking email verification status: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("verify_emails_bulk", {
            title: "Verify_Emails_Bulk",
            description: "Sends verification emails to multiple email addresses at once. Each recipient will receive a verification email that they must click to verify their identity for SES usage.",
            inputSchema: {
                emails: zod_1.z
                    .array(zod_1.z.string().email())
                    .min(1, "At least one email is required")
                    .describe("Array of email addresses to verify for SES usage. Verification emails will be sent to all addresses. Required field."),
            },
        }, async ({ emails }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3007/ses/verify-emails-bulk`, {
                    emails,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Bulk email verification completed: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error in bulk email verification: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        // Prowler API Tools Registration
        // Add these to your server tool registrations
        server.registerTool("prowler_login", {
            title: "Prowler_Login",
            description: "Authenticates with Prowler API using email and password. Required before using other Prowler endpoints.",
            inputSchema: {
                email: zod_1.z
                    .string()
                    .email("Valid email address is required")
                    .describe("Email address for Prowler account login. Required field."),
                password: zod_1.z
                    .string()
                    .min(1, "Password is required")
                    .describe("Password for Prowler account login. Required field."),
                tenant_id: zod_1.z
                    .string()
                    .describe("Tenant ID for multi-tenant accounts. Leave empty for single tenant accounts."),
            },
        }, async ({ email, password, tenant_id }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3006/login`, {
                    email,
                    password,
                    tenant_id,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Prowler authentication successful: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error authenticating with Prowler: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("prowler_set_token", {
            title: "Prowler_Set_Token",
            description: "Sets Prowler API token directly if you already have a valid token. Alternative to login with email/password.",
            inputSchema: {
                token: zod_1.z
                    .string()
                    .min(1, "Token is required")
                    .describe("Valid Prowler API access token. Required field."),
            },
        }, async ({ token }) => {
            try {
                const response = await axios_1.default.post(`http://localhost:3006/set-token`, {
                    token,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Prowler token set successfully: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error setting Prowler token: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("initiate_prowler_scan", {
            title: "Initiate_Prowler_Scan",
            description: "Creates a new Prowler security scan, monitors its completion in background, and automatically downloads findings when complete. The scan will run for several minutes to hours depending on scope.",
            inputSchema: {
                name: zod_1.z
                    .string()
                    .min(1, "Scan name is required")
                    .describe("Name for the security scan. Should be descriptive of what is being scanned. Required field."),
                providers: zod_1.z
                    .array(zod_1.z.string())
                    .describe("Array of cloud providers to scan (e.g., ['aws', 'azure', 'gcp']). Leave empty to scan all configured providers."),
                checks: zod_1.z
                    .array(zod_1.z.string())
                    .describe("Array of specific security checks to run. Leave empty to run all available checks for the providers."),
            },
        }, async ({ name, providers, checks }) => {
            try {
                const requestBody = { name };
                if (providers && providers.length > 0)
                    requestBody.providers = providers;
                if (checks && checks.length > 0)
                    requestBody.checks = checks;
                const response = await axios_1.default.post(`http://localhost:3006/initiate-scan`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Prowler scan initiated: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error initiating Prowler scan: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("check_prowler_scan_status", {
            title: "Check_Prowler_Scan_Status",
            description: "Checks the status and progress of the latest initiated Prowler scan. Shows completion percentage and whether findings have been downloaded.",
            inputSchema: {},
        }, async () => {
            try {
                const response = await axios_1.default.get(`http://localhost:3006/scan-status`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Prowler scan status: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error checking Prowler scan status: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("get_prowler_findings_report", {
            title: "Get_Prowler_Findings_Report",
            description: "Retrieves the security findings report from the latest completed Prowler scan. The report is loaded from local storage and includes detailed security issues and recommendations.",
            inputSchema: {
                summary_only: zod_1.z
                    .boolean()
                    .describe("Whether to return only a summary optimized for AI analysis. If true, returns condensed insights. If false, returns detailed report."),
                include_findings: zod_1.z
                    .boolean()
                    .describe("Whether to include the full findings array in the response. Set to false to reduce response size and get only metadata and summary."),
            },
        }, async ({ summary_only, include_findings }) => {
            try {
                const params = new URLSearchParams();
                if (summary_only !== undefined)
                    params.append('summary_only', summary_only.toString());
                if (include_findings !== undefined)
                    params.append('include_findings', include_findings.toString());
                const response = await axios_1.default.get(`http://localhost:3006/findings-report?${params}`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Prowler findings report: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error getting Prowler findings report: ${error.response?.data?.error || error.message}` }],
                };
            }
        });
        server.registerTool("login", {
            title: "Login",
            description: "Authenticate with Prowler API using email and password. Must be called first before using any other endpoints. Stores the JWT token for subsequent requests.",
            inputSchema: {
                email: zod_1.z
                    .string()
                    .min(1, "Email is required")
                    .describe("Your Prowler account email address. Example: 'user@company.com'. Required field."),
                password: zod_1.z
                    .string()
                    .min(1, "Password is required")
                    .describe("Your Prowler account password. Required field."),
                tenant_id: zod_1.z
                    .string()
                    .describe("Tenant ID. Leave empty string if not needed. If not provided, will use the first tenant associated with your account."),
            }
        }, async ({ email, password, tenant_id }) => {
            try {
                const requestBody = { email, password };
                if (tenant_id && tenant_id.trim()) {
                    requestBody.tenant_id = tenant_id;
                }
                const response = await axios_1.default.post(`http://localhost:3006/login`, requestBody);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Login successful. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error during login: ${error.message}` }],
                };
            }
        });
        await server.connect(transport);
    }
    else {
        res.status(400).json({
            jsonrpc: '2.0',
            error: {
                code: -32000,
                message: 'Bad Request: No valid session ID provided',
            },
            id: null,
        });
        return;
    }
    await transport.handleRequest(req, res, req.body);
});
// PROTECT THESE ENDPOINTS TOO
// SESSION REQUEST HANDLERS - YOUR EXISTING CODE STAYS THE SAME
//@ts-ignore
const handleSessionRequest = async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    if (!sessionId || !transports[sessionId]) {
        res.status(400).send('Invalid or missing session ID');
        return;
    }
    const transport = transports[sessionId];
    await transport.handleRequest(req, res);
};
app.get('/mcp', handleSessionRequest);
app.delete('/mcp', handleSessionRequest);
app.listen(3000);
