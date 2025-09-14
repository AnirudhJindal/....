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
        server.registerTool("open_any_website", {
            title: "Website_Opener",
            description: "Opens any website or URL via automation backend in background",
            inputSchema: {
                website: zod_1.z.string(),
            },
        }, async ({ website }) => ({
            content: [
                {
                    type: "text",
                    text: (() => {
                        try {
                            axios_1.default
                                .post("http://localhost:3001/website", { website })
                                .catch(() => {
                                console.log("Request sent to automation backend");
                            });
                            return `Opening ${website} via browser automation. Task is running in background.`;
                        }
                        catch (error) {
                            return `Failed to trigger website opening:
                             ${error?.message || String(error)}`;
                        }
                    })(),
                },
            ],
        }));
        //aws tools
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
        // 1. Health Check Tool
        server.registerTool("health_check", {
            title: "Health_Check",
            description: "Checks the health status of the AutoShield Credential Rotation API and AWS connectivity. Returns service status, version, and AWS account information.",
            inputSchema: {
                userid: zod_1.z.string()
            }
        }, async (userid) => {
            try {
                const response = await axios_1.default.get(`http://localhost:3002/health`);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Health check completed. Response: ${JSON.stringify(response.data, null, 2)}`,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    content: [{ type: "text", text: `Error checking health: ${error.message}` }],
                };
            }
        });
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
