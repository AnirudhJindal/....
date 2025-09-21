"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const axios_1 = __importDefault(require("axios"));
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const dotenv_1 = require("dotenv");
(0, dotenv_1.config)();
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3006;
const PROWLER_BASE_URL = process.env.PROWLER_BASE_URL || "https://api.prowler.com";
const DATA_DIR = path_1.default.join(__dirname, "prowler_data");
// Global token and scan tracking
let currentToken = null;
let latestScanId = null;
let latestScanFile = null;
app.use(express_1.default.json());
// Ensure data directory exists
const ensureDataDir = async () => {
    try {
        await promises_1.default.mkdir(DATA_DIR, { recursive: true });
    }
    catch (error) {
        console.error("Failed to create data directory:", error);
    }
};
ensureDataDir();
// Axios instance
const api = axios_1.default.create({
    baseURL: PROWLER_BASE_URL,
    headers: { "Content-Type": "application/vnd.api+json" },
});
api.interceptors.request.use((config) => {
    if (currentToken) {
        config.headers["Authorization"] = `Bearer ${currentToken}`;
    }
    return config;
});
// Utility functions from working version
const summarizeFindings = (findings) => {
    const summary = {
        total: findings.length,
        by_status: {},
        by_severity: {},
        by_provider: {},
        critical_findings: findings
            .filter(f => f.attributes.severity === 'critical')
            .slice(0, 10)
            .map(f => ({
            id: f.id,
            check_id: f.attributes.check_id,
            status: f.attributes.status,
            severity: f.attributes.severity
        })),
        recent_changes: findings
            .filter(f => f.attributes.delta === 'new' || f.attributes.delta === 'changed')
            .slice(0, 10)
            .map(f => ({
            id: f.id,
            delta: f.attributes.delta,
            check_id: f.attributes.check_id
        }))
    };
    // Count by status
    findings.forEach(finding => {
        const status = finding.attributes.status;
        summary.by_status[status] = (summary.by_status[status] || 0) + 1;
    });
    // Count by severity
    findings.forEach(finding => {
        const severity = finding.attributes.severity;
        summary.by_severity[severity] = (summary.by_severity[severity] || 0) + 1;
    });
    return summary;
};
const saveDataToFile = async (data, filename) => {
    const filepath = path_1.default.join(DATA_DIR, filename);
    await promises_1.default.writeFile(filepath, JSON.stringify(data, null, 2));
    return filepath;
};
const loadDataFromFile = async (filename) => {
    const filepath = path_1.default.join(DATA_DIR, filename);
    try {
        const data = await promises_1.default.readFile(filepath, 'utf-8');
        return JSON.parse(data);
    }
    catch (error) {
        return null;
    }
};
const waitForScanCompletion = async (scanId, maxWaitTime = 1800000) => {
    const startTime = Date.now();
    const pollInterval = 10000; // 10 seconds
    while (Date.now() - startTime < maxWaitTime) {
        try {
            const response = await api.get(`/api/v1/scans/${scanId}`);
            const scan = response.data.data;
            console.log(`Scan ${scanId} status: ${scan.attributes.state} - Progress: ${scan.attributes.progress || 0}%`);
            if (scan.attributes.state === 'completed') {
                return scan;
            }
            if (scan.attributes.state === 'failed' || scan.attributes.state === 'cancelled') {
                throw new Error(`Scan failed with state: ${scan.attributes.state}`);
            }
            await new Promise(resolve => setTimeout(resolve, pollInterval));
        }
        catch (error) {
            console.error('Error polling scan status:', error);
            throw error;
        }
    }
    throw new Error('Scan timeout - exceeded maximum wait time');
};
const downloadScanFindings = async (scanId) => {
    try {
        // Use the working endpoint pattern from document 4
        const response = await api.get("/api/v1/findings/latest", {
            params: { "page[size]": 1000, scan_id: scanId }
        });
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `scan_${scanId}_findings_${timestamp}.json`;
        const findings = response.data.data;
        // Process and save findings using working logic
        const processedData = {
            scan_id: scanId,
            downloaded_at: new Date().toISOString(),
            total_findings: findings.length,
            findings: findings,
            metadata: response.data.meta || {},
            summary: summarizeFindings(findings)
        };
        await saveDataToFile(processedData, filename);
        return {
            filename,
            totalFindings: processedData.total_findings,
            summary: processedData.summary
        };
    }
    catch (error) {
        console.error('Error downloading scan findings:', error);
        throw error;
    }
};
// Error handler
const handleError = (error, res) => {
    const status = error.response?.status || 500;
    const message = error.response?.data || error.message || "Something went wrong";
    res.status(status).json({ error: message });
};
// ========== AUTHENTICATION ==========
app.post("/login", async (req, res) => {
    try {
        const { email, password, tenant_id } = req.body;
        console.log('=== LOGIN ATTEMPT ===');
        console.log('Email:', email);
        console.log('Has password:', !!password);
        console.log('Prowler URL:', PROWLER_BASE_URL);
        if (!email || !password) {
            return res.status(400).json({
                error: "Email and password are required",
                debug: { hasEmail: !!email, hasPassword: !!password }
            });
        }
        const loginPayload = {
            data: {
                type: "tokens",
                attributes: { email, password, ...(tenant_id && { tenant_id }) },
            },
        };
        const response = await axios_1.default.post(`${PROWLER_BASE_URL}/api/v1/tokens`, loginPayload, { headers: { "Content-Type": "application/vnd.api+json" } });
        const { access } = response.data.data.attributes;
        currentToken = access;
        console.log('✅ Login successful');
        res.json({
            message: "Login successful",
            authenticated: true,
            token: access
        });
    }
    catch (error) {
        console.error('=== LOGIN ERROR ===');
        console.error('Error:', error.message);
        console.error('Status:', error.response?.status);
        currentToken = null;
        handleError(error, res);
    }
});
app.post("/set-token", (req, res) => {
    const { token } = req.body;
    if (!token) {
        return res.status(400).json({ error: "Token is required" });
    }
    currentToken = token;
    res.json({ message: "Token set successfully", authenticated: true });
});
// ========== MAIN 3 ENDPOINTS (Using Working Logic) ==========
// 1. INITIATE SCAN - Using working scan creation from document 4
app.post("/initiate-scan", async (req, res) => {
    try {
        if (!currentToken) {
            return res.status(401).json({
                error: "Not authenticated. Please login first."
            });
        }
        const { name, providers, checks } = req.body;
        if (!name) {
            return res.status(400).json({
                error: "Scan name is required"
            });
        }
        console.log('=== SCAN INITIATION ===');
        console.log('Request body:', JSON.stringify(req.body, null, 2));
        // Use the working scan creation logic from document 4
        const scanPayload = {
            data: {
                type: "scans",
                attributes: {
                    name,
                    ...(providers && { providers }),
                    ...(checks && { checks })
                }
            }
        };
        const createResponse = await api.post("/api/v1/scans", scanPayload);
        const scanId = createResponse.data.data.id;
        latestScanId = scanId;
        console.log(`✅ Scan created with ID: ${scanId}`);
        res.json({
            success: true,
            message: "Scan initiated and monitoring started",
            scanId: scanId,
            status: "running",
            note: "Scan is running in background. Check /scan-status for updates."
        });
        // Background monitoring
        waitForScanCompletion(scanId)
            .then(async (completedScan) => {
            console.log(`✅ Scan ${scanId} completed. Downloading findings...`);
            const downloadResult = await downloadScanFindings(scanId);
            latestScanFile = downloadResult.filename;
            console.log(`✅ Findings downloaded: ${downloadResult.filename}`);
        })
            .catch((error) => {
            console.error(`❌ Scan ${scanId} failed:`, error.message);
        });
    }
    catch (error) {
        console.error('=== SCAN INITIATION ERROR ===');
        console.error('Error:', error.message);
        console.error('Response status:', error.response?.status);
        console.error('Response data:', JSON.stringify(error.response?.data, null, 2));
        handleError(error, res);
    }
});
// 2. GET SCAN STATUS
app.get("/scan-status", async (req, res) => {
    try {
        if (!currentToken) {
            return res.status(401).json({ error: "Not authenticated. Please login first." });
        }
        if (!latestScanId) {
            return res.json({
                message: "No scan initiated yet",
                hasActiveScan: false
            });
        }
        const response = await api.get(`/api/v1/scans/${latestScanId}`);
        const scan = response.data.data;
        res.json({
            scanId: latestScanId,
            name: scan.attributes.name,
            state: scan.attributes.state,
            progress: scan.attributes.progress || 0,
            started_at: scan.attributes.started_at,
            completed_at: scan.attributes.completed_at,
            downloadedFile: latestScanFile,
            isDownloaded: !!latestScanFile,
            hasActiveScan: true
        });
    }
    catch (error) {
        handleError(error, res);
    }
});
// 3. GET FINDINGS REPORT
app.get("/findings-report", async (req, res) => {
    try {
        if (!latestScanFile) {
            return res.status(404).json({
                error: "No scan findings available. Please initiate a scan first.",
                suggestion: "Use POST /initiate-scan to start a new scan"
            });
        }
        const data = await loadDataFromFile(latestScanFile);
        if (!data) {
            return res.status(500).json({
                error: "Could not read scan file",
                file: latestScanFile
            });
        }
        const { summary_only = false, include_findings = true } = req.query;
        if (summary_only === 'true') {
            // Return AI-friendly summary
            res.json({
                scan_id: data.scan_id,
                downloaded_at: data.downloaded_at,
                total_findings: data.total_findings,
                summary: data.summary,
                top_critical_findings: data.summary.critical_findings,
                recommendations: {
                    immediate_action_required: data.summary.critical_findings.length > 0,
                    total_issues_to_fix: data.summary.by_status['FAIL'] || 0,
                    compliance_score: Math.round(((data.summary.by_status['PASS'] || 0) / data.total_findings) * 100) + '%'
                },
                file_source: latestScanFile
            });
        }
        else if (include_findings === 'false') {
            // Return without full findings array
            const { findings, ...dataWithoutFindings } = data;
            res.json(dataWithoutFindings);
        }
        else {
            // Return full report
            res.json(data);
        }
    }
    catch (error) {
        handleError(error, res);
    }
});
// ========== DEBUGGING ENDPOINTS ==========
app.get("/test-connection", async (req, res) => {
    try {
        console.log('=== CONNECTION TEST ===');
        console.log('Prowler URL:', PROWLER_BASE_URL);
        console.log('Has token:', !!currentToken);
        if (!currentToken) {
            return res.json({
                connection: "Cannot test - not authenticated",
                prowlerUrl: PROWLER_BASE_URL,
                hasToken: false,
                message: "Login first to test API connection"
            });
        }
        const response = await api.get("/api/v1/scans", {
            params: { "page[size]": 1 }
        });
        res.json({
            connection: "SUCCESS",
            prowlerUrl: PROWLER_BASE_URL,
            hasToken: true,
            responseStatus: response.status,
            canAccessScans: true,
            sampleData: response.data.data?.[0] || "No scans found",
            message: "Prowler API connection working"
        });
    }
    catch (error) {
        console.error('Connection test failed:', error.message);
        res.status(error.response?.status || 500).json({
            connection: "FAILED",
            prowlerUrl: PROWLER_BASE_URL,
            hasToken: !!currentToken,
            error: error.message,
            statusCode: error.response?.status,
            prowlerError: error.response?.data,
            message: "Cannot connect to Prowler API"
        });
    }
});
app.get("/debug-info", (req, res) => {
    res.json({
        environment: {
            NODE_ENV: process.env.NODE_ENV,
            PORT: PORT,
            PROWLER_BASE_URL: PROWLER_BASE_URL,
            DATA_DIR: DATA_DIR
        },
        authentication: {
            hasToken: !!currentToken,
            tokenLength: currentToken ? currentToken.length : 0
        },
        currentScan: {
            latestScanId,
            latestScanFile,
            hasActiveData: !!(latestScanId && latestScanFile)
        },
        timestamp: new Date().toISOString()
    });
});
// ========== UTILITY ENDPOINTS ==========
app.get("/health", (req, res) => {
    res.json({
        status: "OK",
        authenticated: !!currentToken,
        latestScan: latestScanId,
        latestFile: latestScanFile,
        timestamp: new Date().toISOString()
    });
});
app.get("/", (req, res) => {
    res.json({
        message: "Fixed Prowler API - 3 Main Endpoints",
        authentication: {
            status: currentToken ? "Authenticated" : "Not authenticated",
            endpoints: [
                "POST /login - Login with email/password",
                "POST /set-token - Set token directly"
            ]
        },
        main_endpoints: {
            "1_initiate_scan": {
                method: "POST",
                endpoint: "/initiate-scan",
                description: "Creates scan, waits for completion, downloads findings automatically"
            },
            "2_scan_status": {
                method: "GET",
                endpoint: "/scan-status",
                description: "Check status of latest initiated scan"
            },
            "3_findings_report": {
                method: "GET",
                endpoint: "/findings-report",
                description: "Get findings report from downloaded scan file"
            }
        },
        debugging: [
            "GET /test-connection - Test Prowler API connection",
            "GET /debug-info - Show current configuration"
        ],
        current_state: {
            authenticated: !!currentToken,
            active_scan: latestScanId,
            downloaded_file: latestScanFile
        }
    });
});
app.listen(PORT, () => {
    console.log(`Fixed Prowler API running on port ${PORT}`);
    console.log(`Prowler API: ${PROWLER_BASE_URL}`);
    console.log(`Data Directory: ${DATA_DIR}`);
    console.log("\n=== 3 MAIN ENDPOINTS ===");
    console.log("1. POST /initiate-scan - Start scan & auto-download");
    console.log("2. GET /scan-status - Check scan progress");
    console.log("3. GET /findings-report - Get downloaded findings");
    console.log("\n=== DEBUGGING ===");
    console.log("GET /test-connection - Test API connection");
    console.log("GET /debug-info - Show configuration");
});
