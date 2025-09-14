// server.ts
import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import crypto from "crypto";
import {
  IAMClient,
  CreateLoginProfileCommand,
  UpdateLoginProfileCommand,
  DeleteAccessKeyCommand,
  CreateAccessKeyCommand,
  ListAccessKeysCommand,
  ListUsersCommand,
} from "@aws-sdk/client-iam";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

// ------------------ INIT ------------------
dotenv.config();
const app = express();
app.use(express.json());

console.log("ENV check =>", {
  AWS_REGION: process.env.AWS_DEFAULT_REGION ? "SET" : "NOT SET",
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ? "SET" : "NOT SET",
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ? "SET" : "NOT SET",
});

const iamClient = new IAMClient({ region: process.env.AWS_DEFAULT_REGION });
const stsClient = new STSClient({ region: process.env.AWS_DEFAULT_REGION });

// ------------------ HELPERS ------------------
function generateAWSCompliantPassword(length = 20): string {
  const charset =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+~";
  let password = "";
  while (true) {
    password = Array.from(
      crypto.randomFillSync(new Uint32Array(length)),
      (x) => charset[x % charset.length]
    ).join("");
    if (
      /[a-z]/.test(password) &&
      /[A-Z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^a-zA-Z0-9]/.test(password)
    ) {
      return password;
    }
  }
}

async function getAccountId(): Promise<string> {
  const res = await stsClient.send(new GetCallerIdentityCommand({}));
  if (!res.Account) throw new Error("Could not retrieve AWS Account ID");
  return res.Account;
}

// ------------------ SCHEMAS ------------------
const UsernameSchema = z.object({
  username: z.string().min(1, "Username is required"),
});

interface ConsolePasswordRotationOptions {
  rotate: boolean;
  forceReset: boolean;
  notifyUser: boolean;
}

interface AccessKeyRotationOptions {
  rotate: boolean;
  deleteOldKeys: boolean;
}

interface RotationOptions {
  rotateConsolePassword: boolean;
  rotateAccessKeys: boolean;
  forcePasswordReset: boolean;
  deleteOldKeys: boolean;
  notifyUser: boolean;
  dryRun?: boolean;
}

// ------------------ ROTATION LOGIC ------------------
async function rotateUserConsolePassword(
  username: string,
  options: ConsolePasswordRotationOptions
) {
  if (!options.rotate) return { rotated: false };
  const newPassword = generateAWSCompliantPassword();
  try {
    await iamClient.send(
      new UpdateLoginProfileCommand({
        UserName: username,
        Password: newPassword,
        PasswordResetRequired: options.forceReset,
      })
    );
  } catch (err: any) {
    if (err.name === "NoSuchEntity") {
      await iamClient.send(
        new CreateLoginProfileCommand({
          UserName: username,
          Password: newPassword,
          PasswordResetRequired: options.forceReset,
        })
      );
    } else throw err;
  }
  return { rotated: true, newPassword };
}

async function rotateUserAccessKeys(
  username: string,
  options: AccessKeyRotationOptions
) {
  if (!options.rotate) return { rotated: false };
  const keys = await iamClient.send(
    new ListAccessKeysCommand({ UserName: username })
  );
  if (options.deleteOldKeys) {
    for (const key of keys.AccessKeyMetadata || []) {
      if (key.AccessKeyId) {
        await iamClient.send(
          new DeleteAccessKeyCommand({
            UserName: username,
            AccessKeyId: key.AccessKeyId,
          })
        );
      }
    }
  }
  const newKey = await iamClient.send(
    new CreateAccessKeyCommand({ UserName: username })
  );
  return {
    rotated: true,
    accessKeyId: newKey.AccessKey?.AccessKeyId,
    secretAccessKey: newKey.AccessKey?.SecretAccessKey,
  };
}

async function rotateUserCredentials(
  username: string,
  options: RotationOptions
) {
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

async function rotateBulkCredentials(options: RotationOptions) {
  const users = await iamClient.send(new ListUsersCommand({}));
  const results: any[] = [];
  for (const user of users.Users || []) {
    if (!user.UserName) continue;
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
    const options: RotationOptions = req.body;
    const result = await rotateUserCredentials(
      params.data.username,
      options
    );
    res.json(result);
  } catch (err: any) {
    console.error("Error rotating user credentials:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/credentials/bulk-rotate", async (req, res) => {
  try {
    const options: RotationOptions = req.body;
    const result = await rotateBulkCredentials(options);
    res.json(result);
  } catch (err: any) {
    console.error("Error in bulk rotation:", err);
    res.status(500).json({ error: err.message });
  }
});

// ------------------ SERVER ------------------
const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`IAM rotation service running at http://localhost:${PORT}`);
});

// ------------------ EXPORTS (for Lambda etc.) ------------------
export {
  rotateUserCredentials,
  rotateBulkCredentials,
  scheduledCredentialRotation,
};

async function scheduledCredentialRotation() {
  return await rotateBulkCredentials({
    rotateConsolePassword: true,
    rotateAccessKeys: true,
    forcePasswordReset: true,
    deleteOldKeys: true,
    notifyUser: true,
  });
}
