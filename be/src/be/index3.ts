import express, { Request, Response } from "express";
import { z } from "zod";
import dotenv from "dotenv";
import {
  SecurityHubClient,
  GetFindingsCommand,
  DescribeHubCommand,
  EnableSecurityHubCommand,
  GetInsightResultsCommand,
  GetFindingSummaryCommand,
  Finding,
  AwsSecurityFinding
} from "@aws-sdk/client-securityhub";
import {
  IAMClient,
  GetUserCommand,
  GetRoleCommand,
  GetGroupCommand,
  GetPolicyCommand,
  User,
  Role,
  Group
} from "@aws-sdk/client-iam";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

dotenv.config();

const app = express();
app.use(express.json());

// ------------------- Types -------------------
interface SecurityIssueBreakdown {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

interface ComplianceBreakdown {
  passed: number;
  failed: number;
  warning: number;
  notAvailable: number;
}

interface IAMSpecificBreakdown {
  roles: number;
  users: number;
  policies: number;
  groups: number;
  accessKeys: number;
}

interface TopIssue {
  title?: string;
  severity?: string;
  resourceType?: string;
  resourceId?: string;
  description?: string;
  complianceStatus?: string;
}

interface SecurityScore {
  total: number;
  criticalIssues: number;
  score: number;
  grade: string;
}

interface SecuritySummary {
  scanTimestamp: string;
  accountId: string;
  totalFindings: number;
  severityBreakdown: SecurityIssueBreakdown;
  complianceBreakdown: ComplianceBreakdown;
  resourceTypeBreakdown: Record<string, number>;
  iamSpecific: IAMSpecificBreakdown;
  topIssues: TopIssue[];
  securityScore: SecurityScore;
}

interface FindingRecommendation {
  title?: string;
  description?: string;
  severity?: string;
  remediation?: string;
  complianceStatus?: string;
}

interface SecurityFindingsResponse {
  count: number;
  findings: AwsSecurityFinding[];
  nextToken?: string;
  filters?: {
    severity?: string;
    resourceType?: string;
    complianceStatus?: string;
    maxResults?: number;
  };
}

interface IAMFindingsResponse extends SecurityFindingsResponse {
  totalFindings: number;
  findingsByResourceType: Record<string, AwsSecurityFinding[]>;
  summary: Array<{
    resourceType: string;
    count: number;
    criticalCount: number;
    highCount: number;
  }>;
}

interface ResourceSecurityResponse {
  findingsCount: number;
  securityIssues: SecurityIssueBreakdown;
  findings: AwsSecurityFinding[];
  recommendations: FindingRecommendation[];
}

interface UserSecurityResponse extends ResourceSecurityResponse {
  username: string;
  userArn: string;
  userDetails: User | null;
}

interface RoleSecurityResponse extends ResourceSecurityResponse {
  roleName: string;
  roleArn: string;
  roleDetails: Role | null;
}

interface GroupSecurityResponse extends ResourceSecurityResponse {
  groupName: string;
  groupArn: string;
  groupDetails: Group | null;
}

// ------------------- AWS Clients -------------------
const securityHubClient = new SecurityHubClient({
  region: process.env.AWS_DEFAULT_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const iamClient = new IAMClient({
  region: process.env.AWS_DEFAULT_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const stsClient = new STSClient({
  region: process.env.AWS_DEFAULT_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

// ------------------- Helper Functions -------------------
async function getAccountId(): Promise<string> {
  try {
    const command = new GetCallerIdentityCommand({});
    const result = await stsClient.send(command);
    return result.Account!;
  } catch (error) {
    console.error("Error getting account ID:", error);
    return process.env.AWS_ACCOUNT_ID || 'YOUR-ACCOUNT-ID';
  }
}

function calculateSecurityIssues(findings: AwsSecurityFinding[]): SecurityIssueBreakdown {
  return {
    critical: findings.filter(f => f.Severity?.Label === "CRITICAL").length,
    high: findings.filter(f => f.Severity?.Label === "HIGH").length,
    medium: findings.filter(f => f.Severity?.Label === "MEDIUM").length,
    low: findings.filter(f => f.Severity?.Label === "LOW").length,
  };
}

function generateRecommendations(findings: AwsSecurityFinding[]): FindingRecommendation[] {
  return findings.map(finding => ({
    title: finding.Title,
    description: finding.Description,
    severity: finding.Severity?.Label,
    remediation: finding.Remediation?.Recommendation?.Text,
    complianceStatus: finding.Compliance?.Status,
  }));
}

function calculateSecurityScore(findings: AwsSecurityFinding[]): SecurityScore {
  const criticalCount = findings.filter(f => f.Severity?.Label === "CRITICAL").length;
  const highCount = findings.filter(f => f.Severity?.Label === "HIGH").length;
  const score = Math.max(0, 100 - (criticalCount * 10) - (highCount * 5));
  
  let grade: string;
  if (score >= 90) grade = "A";
  else if (score >= 80) grade = "B";
  else if (score >= 70) grade = "C";
  else if (score >= 60) grade = "D";
  else grade = "F";

  return {
    total: findings.length,
    criticalIssues: criticalCount,
    score,
    grade,
  };
}

// ------------------- Zod Schemas -------------------
const SecurityScanSchema = z.object({
  severity: z.enum(["INFORMATIONAL", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  resourceType: z.string().optional(),
  complianceStatus: z.enum(["PASSED", "WARNING", "FAILED", "NOT_AVAILABLE"]).optional(),
  maxResults: z.number().min(1).max(100).optional().default(50),
});

const RoleNameSchema = z.object({
  roleName: z.string().min(1, "Role name is required"),
});

const UsernameSchema = z.object({
  username: z.string().min(1, "Username is required"),
});

const GroupNameSchema = z.object({
  groupName: z.string().min(1, "Group name is required"),
});

type SecurityScanParams = z.infer<typeof SecurityScanSchema>;
type RoleNameParams = z.infer<typeof RoleNameSchema>;
type UsernameParams = z.infer<typeof UsernameSchema>;
type GroupNameParams = z.infer<typeof GroupNameSchema>;

// ------------------- Root Endpoint -------------------
app.get("/", (req: Request, res: Response) => {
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
app.get("/security/status", async (req: Request, res: Response) => {
  try {
    const command = new DescribeHubCommand({});
    const response = await securityHubClient.send(command);
    
    res.json({
      securityHubEnabled: true,
      hubArn: response.HubArn,
      subscribedAt: response.SubscribedAt,
      autoEnableControls: response.AutoEnableControls,
      controlFindingGenerator: response.ControlFindingGenerator,
    });
  } catch (err: any) {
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
app.post("/security/enable", async (req: Request, res: Response) => {
  try {
    const command = new EnableSecurityHubCommand({
      EnableDefaultStandards: true,
    });
    
    const response = await securityHubClient.send(command);
    
    res.status(201).json({
      message: "Security Hub enabled successfully",
      hubArn: response.HubArn,
      subscribedAt: response.SubscribedAt,
      note: "It may take 15-30 minutes for initial findings to appear",
    });
  } catch (err: any) {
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
app.get("/security/findings", async (req: Request, res: Response) => {
  try {
    const parsed = SecurityScanSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors });
    }

    const { severity, resourceType, complianceStatus, maxResults }: SecurityScanParams = parsed.data;

    const filters: any = {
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

    const command = new GetFindingsCommand({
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

    const result: SecurityFindingsResponse = {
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
  } catch (err: any) {
    console.error("Error fetching security findings:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get IAM-specific security findings
app.get("/security/findings/iam", async (req: Request, res: Response) => {
  try {
    const parsed = SecurityScanSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors });
    }

    const { severity, complianceStatus, maxResults }: SecurityScanParams = parsed.data;

    const iamResourceTypes = [
      "AwsIamRole",
      "AwsIamUser", 
      "AwsIamPolicy",
      "AwsIamGroup",
      "AwsIamAccessKey",
    ];

    const filters: any = {
      RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
      ResourceType: iamResourceTypes.map(type => ({ Value: type, Comparison: "EQUALS" })),
    };

    if (severity) {
      filters.SeverityLabel = [{ Value: severity, Comparison: "EQUALS" }];
    }

    if (complianceStatus) {
      filters.ComplianceStatus = [{ Value: complianceStatus, Comparison: "EQUALS" }];
    }

    const command = new GetFindingsCommand({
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
    }, {} as Record<string, AwsSecurityFinding[]>);

    const result: IAMFindingsResponse = {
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
  } catch (err: any) {
    console.error("Error fetching IAM security findings:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get security findings for a specific IAM role
app.get("/security/findings/roles/:roleName", async (req: Request, res: Response) => {
  try {
    const parsed = RoleNameSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors });
    }

    const { roleName }: RoleNameParams = parsed.data;
    const accountId = await getAccountId();
    const roleArn = `arn:aws:iam::${accountId}:role/${roleName}`;

    const command = new GetFindingsCommand({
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
    
    let roleDetails: Role | null = null;
    try {
      const roleCommand = new GetRoleCommand({ RoleName: roleName });
      const roleResponse = await iamClient.send(roleCommand);
      roleDetails = roleResponse.Role || null;
    } catch (roleErr) {
      console.warn(`Could not fetch role details: ${roleErr}`);
    }

    const findings = response.Findings || [];
    
    const result: RoleSecurityResponse = {
      roleName,
      roleArn,
      roleDetails,
      findingsCount: findings.length,
      securityIssues: calculateSecurityIssues(findings),
      findings,
      recommendations: generateRecommendations(findings),
    };

    res.json(result);
  } catch (err: any) {
    console.error("Error fetching role security findings:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get security findings for a specific IAM user
app.get("/security/findings/users/:username", async (req: Request, res: Response) => {
  try {
    const parsed = UsernameSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors });
    }

    const { username }: UsernameParams = parsed.data;
    const accountId = await getAccountId();
    const userArn = `arn:aws:iam::${accountId}:user/${username}`;

    const command = new GetFindingsCommand({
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
    
    let userDetails: User | null = null;
    try {
      const userCommand = new GetUserCommand({ UserName: username });
      const userResponse = await iamClient.send(userCommand);
      userDetails = userResponse.User || null;
    } catch (userErr) {
      console.warn(`Could not fetch user details: ${userErr}`);
    }

    const findings = response.Findings || [];
    
    const result: UserSecurityResponse = {
      username,
      userArn,
      userDetails,
      findingsCount: findings.length,
      securityIssues: calculateSecurityIssues(findings),
      findings,
      recommendations: generateRecommendations(findings),
    };

    res.json(result);
  } catch (err: any) {
    console.error("Error fetching user security findings:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get security findings for a specific IAM group
app.get("/security/findings/groups/:groupName", async (req: Request, res: Response) => {
  try {
    const parsed = GroupNameSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors });
    }

    const { groupName }: GroupNameParams = parsed.data;
    const accountId = await getAccountId();
    const groupArn = `arn:aws:iam::${accountId}:group/${groupName}`;

    const command = new GetFindingsCommand({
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
    
    let groupDetails: Group | null = null;
    try {
      const groupCommand = new GetGroupCommand({ GroupName: groupName });
      const groupResponse = await iamClient.send(groupCommand);
      groupDetails = groupResponse.Group || null;
    } catch (groupErr) {
      console.warn(`Could not fetch group details: ${groupErr}`);
    }

    const findings = response.Findings || [];
    
    const result: GroupSecurityResponse = {
      groupName,
      groupArn,
      groupDetails,
      findingsCount: findings.length,
      securityIssues: calculateSecurityIssues(findings),
      findings,
      recommendations: generateRecommendations(findings),
    };

    res.json(result);
  } catch (err: any) {
    console.error("Error fetching group security findings:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get overall security summary/dashboard
app.get("/security/summary", async (req: Request, res: Response) => {
  try {
    const command = new GetFindingsCommand({
      Filters: {
        RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
      },
      MaxResults: 100,
    });

    const response = await securityHubClient.send(command);
    const findings = response.Findings || [];

    const summary: SecuritySummary = {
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
      }, {} as Record<string, number>),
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
  } catch (err: any) {
    console.error("Error fetching security summary:", err);
    res.status(500).json({ error: err.message });
  }
});

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.json({ 
    status: "healthy", 
    timestamp: new Date().toISOString(),
    service: "AWS Security Hub Scanner",
    port: 3003
  });
});

// ------------------- Server -------------------
const PORT: number = 3003;
app.listen(PORT, () => {
  console.log(`🔒 AWS Security Hub Scanner running on http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}/security/summary`);
  console.log(`🔍 Scan IAM: http://localhost:${PORT}/security/findings/iam`);
});