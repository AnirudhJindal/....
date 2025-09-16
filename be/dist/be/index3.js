"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const dotenv_1 = __importDefault(require("dotenv"));
const client_securityhub_1 = require("@aws-sdk/client-securityhub");
const client_iam_1 = require("@aws-sdk/client-iam");
const client_sts_1 = require("@aws-sdk/client-sts");
dotenv_1.default.config();
const app = (0, express_1.default)();
app.use(express_1.default.json());
// ------------------- AWS Clients -------------------
const securityHubClient = new client_securityhub_1.SecurityHubClient({
    region: process.env.AWS_DEFAULT_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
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
function calculateSecurityIssues(findings) {
    return {
        critical: findings.filter(f => f.Severity?.Label === "CRITICAL").length,
        high: findings.filter(f => f.Severity?.Label === "HIGH").length,
        medium: findings.filter(f => f.Severity?.Label === "MEDIUM").length,
        low: findings.filter(f => f.Severity?.Label === "LOW").length,
    };
}
function generateRecommendations(findings) {
    return findings.map(finding => ({
        title: finding.Title,
        description: finding.Description,
        severity: finding.Severity?.Label,
        remediation: finding.Remediation?.Recommendation?.Text,
        complianceStatus: finding.Compliance?.Status,
    }));
}
function calculateSecurityScore(findings) {
    const criticalCount = findings.filter(f => f.Severity?.Label === "CRITICAL").length;
    const highCount = findings.filter(f => f.Severity?.Label === "HIGH").length;
    const score = Math.max(0, 100 - (criticalCount * 10) - (highCount * 5));
    let grade;
    if (score >= 90)
        grade = "A";
    else if (score >= 80)
        grade = "B";
    else if (score >= 70)
        grade = "C";
    else if (score >= 60)
        grade = "D";
    else
        grade = "F";
    return {
        total: findings.length,
        criticalIssues: criticalCount,
        score,
        grade,
    };
}
// ------------------- Zod Schemas -------------------
const SecurityScanSchema = zod_1.z.object({
    severity: zod_1.z.enum(["INFORMATIONAL", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
    resourceType: zod_1.z.string().optional(),
    complianceStatus: zod_1.z.enum(["PASSED", "WARNING", "FAILED", "NOT_AVAILABLE"]).optional(),
    maxResults: zod_1.z.number().min(1).max(100).optional().default(50),
});
const RoleNameSchema = zod_1.z.object({
    roleName: zod_1.z.string().min(1, "Role name is required"),
});
const UsernameSchema = zod_1.z.object({
    username: zod_1.z.string().min(1, "Username is required"),
});
const GroupNameSchema = zod_1.z.object({
    groupName: zod_1.z.string().min(1, "Group name is required"),
});
// ------------------- Root Endpoint -------------------
app.get("/", (req, res) => {
    res.json({
        service: "AWS Security Hub Scanner",
        version: "1.0.0",
        port: 3003,
        endpoints: {
            status: "GET /security/status",
            enable: "POST /security/enable",
            allFindings: "GET /security/findings",
            iamFindings: "GET /security/findings/iam",
            roleFindings: "GET /security/findings/roles/:roleName",
            userFindings: "GET /security/findings/users/:username",
            groupFindings: "GET /security/findings/groups/:groupName",
            summary: "GET /security/summary",
        },
        queryParams: {
            severity: ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"],
            complianceStatus: ["PASSED", "FAILED", "WARNING", "NOT_AVAILABLE"],
            maxResults: "1-100 (default: 50)",
        }
    });
});
// ================= SECURITY HUB SCANNING ENDPOINTS =================
// Check if Security Hub is enabled
app.get("/security/status", async (req, res) => {
    try {
        const command = new client_securityhub_1.DescribeHubCommand({});
        const response = await securityHubClient.send(command);
        res.json({
            securityHubEnabled: true,
            hubArn: response.HubArn,
            subscribedAt: response.SubscribedAt,
            autoEnableControls: response.AutoEnableControls,
            controlFindingGenerator: response.ControlFindingGenerator,
        });
    }
    catch (err) {
        console.error("Error checking Security Hub status:", err);
        if (err.name === "InvalidAccessException") {
            return res.json({
                securityHubEnabled: false,
                message: "Security Hub is not enabled. Use POST /security/enable to enable it.",
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Enable Security Hub (if not already enabled)
app.post("/security/enable", async (req, res) => {
    try {
        const command = new client_securityhub_1.EnableSecurityHubCommand({
            EnableDefaultStandards: true,
        });
        const response = await securityHubClient.send(command);
        res.status(201).json({
            message: "Security Hub enabled successfully",
            hubArn: response.HubArn,
            subscribedAt: response.SubscribedAt,
            note: "It may take 15-30 minutes for initial findings to appear",
        });
    }
    catch (err) {
        console.error("Error enabling Security Hub:", err);
        if (err.name === "ResourceConflictException") {
            return res.status(409).json({
                error: "Security Hub is already enabled in this account"
            });
        }
        res.status(500).json({ error: err.message });
    }
});
// Get all security findings
app.get("/security/findings", async (req, res) => {
    try {
        const parsed = SecurityScanSchema.safeParse(req.query);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { severity, resourceType, complianceStatus, maxResults } = parsed.data;
        const filters = {
            RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
        };
        if (severity) {
            filters.SeverityLabel = [{ Value: severity, Comparison: "EQUALS" }];
        }
        if (resourceType) {
            filters.ResourceType = [{ Value: resourceType, Comparison: "EQUALS" }];
        }
        if (complianceStatus) {
            filters.ComplianceStatus = [{ Value: complianceStatus, Comparison: "EQUALS" }];
        }
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: filters,
            MaxResults: maxResults,
            SortCriteria: [
                {
                    Field: "SeverityLabel",
                    SortOrder: "desc",
                },
            ],
        });
        const response = await securityHubClient.send(command);
        const result = {
            count: response.Findings?.length || 0,
            findings: response.Findings || [],
            nextToken: response.NextToken,
            filters: {
                severity,
                resourceType,
                complianceStatus,
                maxResults,
            },
        };
        res.json(result);
    }
    catch (err) {
        console.error("Error fetching security findings:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get IAM-specific security findings
app.get("/security/findings/iam", async (req, res) => {
    try {
        const parsed = SecurityScanSchema.safeParse(req.query);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { severity, complianceStatus, maxResults } = parsed.data;
        const iamResourceTypes = [
            "AwsIamRole",
            "AwsIamUser",
            "AwsIamPolicy",
            "AwsIamGroup",
            "AwsIamAccessKey",
        ];
        const filters = {
            RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
            ResourceType: iamResourceTypes.map(type => ({ Value: type, Comparison: "EQUALS" })),
        };
        if (severity) {
            filters.SeverityLabel = [{ Value: severity, Comparison: "EQUALS" }];
        }
        if (complianceStatus) {
            filters.ComplianceStatus = [{ Value: complianceStatus, Comparison: "EQUALS" }];
        }
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: filters,
            MaxResults: maxResults,
            SortCriteria: [
                {
                    Field: "SeverityRank",
                    SortOrder: "desc",
                },
            ],
        });
        const response = await securityHubClient.send(command);
        const findings = response.Findings || [];
        const findingsByType = findings.reduce((acc, finding) => {
            const resourceType = finding.Resources?.[0]?.Type || "Unknown";
            if (!acc[resourceType]) {
                acc[resourceType] = [];
            }
            acc[resourceType].push(finding);
            return acc;
        }, {});
        const result = {
            totalFindings: findings.length,
            findingsByResourceType: findingsByType,
            summary: Object.keys(findingsByType).map(type => ({
                resourceType: type,
                count: findingsByType[type].length,
                criticalCount: findingsByType[type].filter(f => f.Severity?.Label === "CRITICAL").length,
                highCount: findingsByType[type].filter(f => f.Severity?.Label === "HIGH").length,
            })),
            count: findings.length,
            findings: findings,
            nextToken: response.NextToken,
            filters: { severity, complianceStatus, maxResults },
        };
        res.json(result);
    }
    catch (err) {
        console.error("Error fetching IAM security findings:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get security findings for a specific IAM role
app.get("/security/findings/roles/:roleName", async (req, res) => {
    try {
        const parsed = RoleNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { roleName } = parsed.data;
        const accountId = await getAccountId();
        const roleArn = `arn:aws:iam::${accountId}:role/${roleName}`;
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: {
                RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
                ResourceId: [{ Value: roleArn, Comparison: "EQUALS" }],
                ResourceType: [{ Value: "AwsIamRole", Comparison: "EQUALS" }],
            },
            SortCriteria: [
                {
                    Field: "SeverityRank",
                    SortOrder: "desc",
                },
            ],
        });
        const response = await securityHubClient.send(command);
        let roleDetails = null;
        try {
            const roleCommand = new client_iam_1.GetRoleCommand({ RoleName: roleName });
            const roleResponse = await iamClient.send(roleCommand);
            roleDetails = roleResponse.Role || null;
        }
        catch (roleErr) {
            console.warn(`Could not fetch role details: ${roleErr}`);
        }
        const findings = response.Findings || [];
        const result = {
            roleName,
            roleArn,
            roleDetails,
            findingsCount: findings.length,
            securityIssues: calculateSecurityIssues(findings),
            findings,
            recommendations: generateRecommendations(findings),
        };
        res.json(result);
    }
    catch (err) {
        console.error("Error fetching role security findings:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get security findings for a specific IAM user
app.get("/security/findings/users/:username", async (req, res) => {
    try {
        const parsed = UsernameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { username } = parsed.data;
        const accountId = await getAccountId();
        const userArn = `arn:aws:iam::${accountId}:user/${username}`;
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: {
                RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
                ResourceId: [{ Value: userArn, Comparison: "EQUALS" }],
                ResourceType: [{ Value: "AwsIamUser", Comparison: "EQUALS" }],
            },
            SortCriteria: [
                {
                    Field: "SeverityRank",
                    SortOrder: "desc",
                },
            ],
        });
        const response = await securityHubClient.send(command);
        let userDetails = null;
        try {
            const userCommand = new client_iam_1.GetUserCommand({ UserName: username });
            const userResponse = await iamClient.send(userCommand);
            userDetails = userResponse.User || null;
        }
        catch (userErr) {
            console.warn(`Could not fetch user details: ${userErr}`);
        }
        const findings = response.Findings || [];
        const result = {
            username,
            userArn,
            userDetails,
            findingsCount: findings.length,
            securityIssues: calculateSecurityIssues(findings),
            findings,
            recommendations: generateRecommendations(findings),
        };
        res.json(result);
    }
    catch (err) {
        console.error("Error fetching user security findings:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get security findings for a specific IAM group
app.get("/security/findings/groups/:groupName", async (req, res) => {
    try {
        const parsed = GroupNameSchema.safeParse(req.params);
        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.errors });
        }
        const { groupName } = parsed.data;
        const accountId = await getAccountId();
        const groupArn = `arn:aws:iam::${accountId}:group/${groupName}`;
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: {
                RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
                ResourceId: [{ Value: groupArn, Comparison: "EQUALS" }],
                ResourceType: [{ Value: "AwsIamGroup", Comparison: "EQUALS" }],
            },
            SortCriteria: [
                {
                    Field: "SeverityRank",
                    SortOrder: "desc",
                },
            ],
        });
        const response = await securityHubClient.send(command);
        let groupDetails = null;
        try {
            const groupCommand = new client_iam_1.GetGroupCommand({ GroupName: groupName });
            const groupResponse = await iamClient.send(groupCommand);
            groupDetails = groupResponse.Group || null;
        }
        catch (groupErr) {
            console.warn(`Could not fetch group details: ${groupErr}`);
        }
        const findings = response.Findings || [];
        const result = {
            groupName,
            groupArn,
            groupDetails,
            findingsCount: findings.length,
            securityIssues: calculateSecurityIssues(findings),
            findings,
            recommendations: generateRecommendations(findings),
        };
        res.json(result);
    }
    catch (err) {
        console.error("Error fetching group security findings:", err);
        res.status(500).json({ error: err.message });
    }
});
// Get overall security summary/dashboard
app.get("/security/summary", async (req, res) => {
    try {
        const command = new client_securityhub_1.GetFindingsCommand({
            Filters: {
                RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
            },
            MaxResults: 100,
        });
        const response = await securityHubClient.send(command);
        const findings = response.Findings || [];
        const summary = {
            scanTimestamp: new Date().toISOString(),
            accountId: await getAccountId(),
            totalFindings: findings.length,
            severityBreakdown: {
                critical: findings.filter(f => f.Severity?.Label === "CRITICAL").length,
                high: findings.filter(f => f.Severity?.Label === "HIGH").length,
                medium: findings.filter(f => f.Severity?.Label === "MEDIUM").length,
                low: findings.filter(f => f.Severity?.Label === "LOW").length,
                informational: findings.filter(f => f.Severity?.Label === "INFORMATIONAL").length,
            },
            complianceBreakdown: {
                passed: findings.filter(f => f.Compliance?.Status === "PASSED").length,
                failed: findings.filter(f => f.Compliance?.Status === "FAILED").length,
                warning: findings.filter(f => f.Compliance?.Status === "WARNING").length,
                notAvailable: findings.filter(f => f.Compliance?.Status === "NOT_AVAILABLE").length,
            },
            resourceTypeBreakdown: findings.reduce((acc, finding) => {
                const resourceType = finding.Resources?.[0]?.Type || "Unknown";
                acc[resourceType] = (acc[resourceType] || 0) + 1;
                return acc;
            }, {}),
            iamSpecific: {
                roles: findings.filter(f => f.Resources?.[0]?.Type === "AwsIamRole").length,
                users: findings.filter(f => f.Resources?.[0]?.Type === "AwsIamUser").length,
                policies: findings.filter(f => f.Resources?.[0]?.Type === "AwsIamPolicy").length,
                groups: findings.filter(f => f.Resources?.[0]?.Type === "AwsIamGroup").length,
                accessKeys: findings.filter(f => f.Resources?.[0]?.Type === "AwsIamAccessKey").length,
            },
            topIssues: findings
                .filter(f => f.Severity?.Label === "CRITICAL" || f.Severity?.Label === "HIGH")
                .slice(0, 10)
                .map(finding => ({
                title: finding.Title,
                severity: finding.Severity?.Label,
                resourceType: finding.Resources?.[0]?.Type,
                resourceId: finding.Resources?.[0]?.Id,
                description: finding.Description,
                complianceStatus: finding.Compliance?.Status,
            })),
            securityScore: calculateSecurityScore(findings),
        };
        res.json(summary);
    }
    catch (err) {
        console.error("Error fetching security summary:", err);
        res.status(500).json({ error: err.message });
    }
});
// Health check endpoint
app.get("/health", (req, res) => {
    res.json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        service: "AWS Security Hub Scanner",
        port: 3003
    });
});
// ------------------- Server -------------------
const PORT = 3003;
app.listen(PORT, () => {
    console.log(`🔒 AWS Security Hub Scanner running on http://localhost:${PORT}`);
    console.log(`📊 Dashboard: http://localhost:${PORT}/security/summary`);
    console.log(`🔍 Scan IAM: http://localhost:${PORT}/security/findings/iam`);
});
