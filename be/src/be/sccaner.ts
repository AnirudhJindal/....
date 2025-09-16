import express from "express";
import axios from "axios";
import { config } from "dotenv";

config();
const app = express();
const PORT = process.env.PORT || 3006;
const PROWLER_BASE_URL =
  process.env.PROWLER_BASE_URL || "https://api.prowler.com";

// Global token (stored in memory only for now)
let currentToken: string | null = null;

app.use(express.json());

// Axios instance
const api = axios.create({
  baseURL: PROWLER_BASE_URL,
  headers: { "Content-Type": "application/vnd.api+json" },
});

// Attach token if present
api.interceptors.request.use((config) => {
  if (currentToken) {
    config.headers["Authorization"] = `Bearer ${currentToken}`;
  }
  return config;
});

// Error handler
const handleError = (error: any, res: any) => {
  const status = error.response?.status || 500;
  const message =
    error.response?.data || error.message || "Something went wrong";
  res.status(status).json({ error: message });
};

// ========== ROUTES ==========

// Login - fetch token and save globally
app.post("/login", async (req, res) => {
  try {
    const { email, password, tenant_id } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const response = await axios.post(
      `${PROWLER_BASE_URL}/api/v1/tokens`,
      {
        data: {
          type: "tokens",
          attributes: {
            email,
            password,
            ...(tenant_id && { tenant_id }),
          },
        },
      },
      { headers: { "Content-Type": "application/vnd.api+json" } }
    );

    const { access } = response.data.data.attributes;

    // Save token globally
    currentToken = access;

    res.json({
      message: "Login successful",
      token: access,
    });
  } catch (error) {
    currentToken = null;
    handleError(error, res);
  }
});

// Set token manually
app.post("/set-token", (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ error: "Token is required" });
  }
  currentToken = token;
  res.json({ message: "Token set successfully", tokenSaved: true });
});

// Clear token
app.post("/clear-token", (req, res) => {
  currentToken = null;
  res.json({ message: "Token cleared", tokenCleared: true });
});

// Status check
app.get("/status", (req, res) => {
  res.json({
    authenticated: !!currentToken,
    token: currentToken ? "Yes ✅" : "No ❌",
  });
});

// ===== Prowler API endpoints =====

// Get all scans
app.get("/scans", async (req, res) => {
  try {
    const response = await api.get("/api/v1/scans", { params: req.query });
    res.json(response.data);
  } catch (error) {
    handleError(error, res);
  }
});

// Create new scan
app.post("/scans", async (req, res) => {
  try {
    const response = await api.post("/api/v1/scans", req.body);
    res.status(202).json(response.data);
  } catch (error) {
    handleError(error, res);
  }
});

// Get specific scan
app.get("/scans/:id", async (req, res) => {
  try {
    const response = await api.get(`/api/v1/scans/${req.params.id}`, {
      params: req.query,
    });
    res.json(response.data);
  } catch (error) {
    handleError(error, res);
  }
});

// Update scan
app.patch("/scans/:id", async (req, res) => {
  try {
    const response = await api.patch(`/api/v1/scans/${req.params.id}`, req.body);
    res.json(response.data);
  } catch (error) {
    handleError(error, res);
  }
});

// Get compliance report (CSV)
app.get("/scans/:id/compliance/:name", async (req, res) => {
  try {
    const response = await api.get(
      `/api/v1/scans/${req.params.id}/compliance/${req.params.name}`,
      { responseType: "stream" }
    );

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${req.params.name}_report.csv"`
    );
    response.data.pipe(res);
  } catch (error) {
    handleError(error, res);
  }
});

// Get scan report (ZIP)
app.get("/scans/:id/report", async (req, res) => {
  try {
    const response = await api.get(`/api/v1/scans/${req.params.id}/report`, {
      responseType: "stream",
    });

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="scan_${req.params.id}_report.zip"`
    );
    response.data.pipe(res);
  } catch (error) {
    handleError(error, res);
  }
});

// Get latest findings
app.get("/findings/latest", async (req, res) => {
  try {
    const response = await api.get("/api/v1/findings/latest", {
      params: req.query,
    });
    res.json(response.data);
  } catch (error) {
    handleError(error, res);
  }
});

// Health check
app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    authenticated: !!currentToken,
    timestamp: new Date().toISOString(),
  });
});

// Root instructions
app.get("/", (req, res) => {
  res.json({
    message: "Prowler API Proxy - Simplified",
    authentication: {
      status: currentToken ? "Authenticated ✅" : "Not authenticated ❌",
      instructions: currentToken
        ? "You can now use all endpoints"
        : "Use POST /login or POST /set-token to authenticate",
    },
    endpoints: {
      auth: [
        "POST /login - Login with email/password (saves token in memory)",
        "POST /set-token - Set token directly (saves in memory)",
        "POST /clear-token - Clear token",
        "GET /status - Check authentication status",
      ],
      prowler: [
        "GET /scans - List all scans",
        "POST /scans - Create new scan",
        "GET /scans/:id - Get specific scan",
        "PATCH /scans/:id - Update scan",
        "GET /scans/:id/compliance/:name - Get compliance report (CSV)",
        "GET /scans/:id/report - Get scan report (ZIP)",
        "GET /findings/latest - Get latest findings",
      ],
    },
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Prowler API Proxy running on port ${PORT}`);
  console.log(`🔗 Prowler API: ${PROWLER_BASE_URL}`);
  console.log(
    `🔐 Token loaded in memory: ${currentToken ? "Yes ✅" : "No ❌"}`
  );
});
