"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.rotateUserCredentials = rotateUserCredentials;
exports.rotateBulkCredentials = rotateBulkCredentials;
exports.scheduledCredentialRotation = scheduledCredentialRotation;
// server.ts
const express_1 = __importDefault(require("express"));
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
const crypto_1 = __importDefault(require("crypto"));
const client_iam_1 = require("@aws-sdk/client-iam");
const client_sts_1 = require("@aws-sdk/client-sts");
// ------------------ INIT ------------------
dotenv_1.default.config();
const app = (0, express_1.default)();
app.use(express_1.default.json());
console.log("ENV check =>", {
    AWS_REGION: process.env.AWS_DEFAULT_REGION ? "SET" : "NOT SET",
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ? "SET" : "NOT SET",
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ? "SET" : "NOT SET",
});
const iamClient = new client_iam_1.IAMClient({ region: process.env.AWS_DEFAULT_REGION });
const stsClient = new client_sts_1.STSClient({ region: process.env.AWS_DEFAULT_REGION });
// ------------------ HELPERS ------------------
function generateAWSCompliantPassword(length = 20) {
    const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+~";
    let password = "";
    while (true) {
        password = Array.from(crypto_1.default.randomFillSync(new Uint32Array(length)), (x) => charset[x % charset.length]).join("");
        if (/[a-z]/.test(password) &&
            /[A-Z]/.test(password) &&
            /[0-9]/.test(password) &&
            /[^a-zA-Z0-9]/.test(password)) {
            return password;
        }
    }
}
async function getAccountId() {
    const res = await stsClient.send(new client_sts_1.GetCallerIdentityCommand({}));
    if (!res.Account)
        throw new Error("Could not retrieve AWS Account ID");
    return res.Account;
}
// ------------------ SCHEMAS ------------------
const UsernameSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required"),
});
// ------------------ ROTATION LOGIC ------------------
async function rotateUserConsolePassword(username, options) {
    if (!options.rotate)
        return { rotated: false };
    const newPassword = generateAWSCompliantPassword();
    try {
        await iamClient.send(new client_iam_1.UpdateLoginProfileCommand({
            UserName: username,
            Password: newPassword,
            PasswordResetRequired: options.forceReset,
        }));
    }
    catch (err) {
        if (err.name === "NoSuchEntity") {
            await iamClient.send(new client_iam_1.CreateLoginProfileCommand({
                UserName: username,
                Password: newPassword,
                PasswordResetRequired: options.forceReset,
            }));
        }
        else
            throw err;
    }
    return { rotated: true, newPassword };
}
async function rotateUserAccessKeys(username, options) {
    if (!options.rotate)
        return { rotated: false };
    const keys = await iamClient.send(new client_iam_1.ListAccessKeysCommand({ UserName: username }));
    if (options.deleteOldKeys) {
        for (const key of keys.AccessKeyMetadata || []) {
            if (key.AccessKeyId) {
                await iamClient.send(new client_iam_1.DeleteAccessKeyCommand({
                    UserName: username,
                    AccessKeyId: key.AccessKeyId,
                }));
            }
        }
    }
    const newKey = await iamClient.send(new client_iam_1.CreateAccessKeyCommand({ UserName: username }));
    return {
        rotated: true,
        accessKeyId: newKey.AccessKey?.AccessKeyId,
        secretAccessKey: newKey.AccessKey?.SecretAccessKey,
    };
}
async function rotateUserCredentials(username, options) {
    if (options.dryRun) {
        return { dryRun: true, username, options };
    }
    const consolePasswordResult = await rotateUserConsolePassword(username, {
        rotate: options.rotateConsolePassword,
        forceReset: options.forcePasswordReset,
        notifyUser: options.notifyUser,
    });
    const accessKeyResult = await rotateUserAccessKeys(username, {
        rotate: options.rotateAccessKeys,
        deleteOldKeys: options.deleteOldKeys,
    });
    return { username, consolePasswordResult, accessKeyResult };
}
async function rotateBulkCredentials(options) {
    const users = await iamClient.send(new client_iam_1.ListUsersCommand({}));
    const results = [];
    for (const user of users.Users || []) {
        if (!user.UserName)
            continue;
        results.push(await rotateUserCredentials(user.UserName, options));
    }
    return results;
}
// ------------------ ROUTES ------------------
app.post("/users/:username/rotate-credentials", async (req, res) => {
    try {
        const params = UsernameSchema.safeParse(req.params);
        if (!params.success) {
            return res.status(400).json({ error: params.error.format() });
        }
        const options = req.body;
        const result = await rotateUserCredentials(params.data.username, options);
        res.json(result);
    }
    catch (err) {
        console.error("Error rotating user credentials:", err);
        res.status(500).json({ error: err.message });
    }
});
app.post("/credentials/bulk-rotate", async (req, res) => {
    try {
        const options = req.body;
        const result = await rotateBulkCredentials(options);
        res.json(result);
    }
    catch (err) {
        console.error("Error in bulk rotation:", err);
        res.status(500).json({ error: err.message });
    }
});
// ------------------ SERVER ------------------
const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
    console.log(`IAM rotation service running at http://localhost:${PORT}`);
});
async function scheduledCredentialRotation() {
    return await rotateBulkCredentials({
        rotateConsolePassword: true,
        rotateAccessKeys: true,
        forcePasswordReset: true,
        deleteOldKeys: true,
        notifyUser: true,
    });
}
