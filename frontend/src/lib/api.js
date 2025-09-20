// lib/api.js

const BASE_URL = "http://localhost:4000"; // 🔹 Change if backend runs elsewhere

/**
 * Fetch all scan results
 */
export async function fetchScans() {
  const res = await fetch(`${BASE_URL}/scans`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch scans");
  return res.json();
}

/**
 * Trigger a full scan (all resources)
 */
export async function triggerScan() {
  const res = await fetch(`${BASE_URL}/scan-all`, { method: "POST" });
  if (!res.ok) throw new Error("Scan failed");
  return res.json();
}

/**
 * Fix an issue by its _id
 */
export async function fixIssue(issueId, options = {}) {
  const params = new URLSearchParams(options).toString();
  const res = await fetch(`${BASE_URL}/fix/${issueId}?${params}`, { method: "POST" });
  if (!res.ok) throw new Error("Fix failed");
  return res.json();
}

/**
 * Validate an issue by its _id
 */
export async function validateIssue(issueId, options = {}) {
  const params = new URLSearchParams(options).toString();
  const res = await fetch(`${BASE_URL}/validate/${issueId}?${params}`, { method: "POST" });
  if (!res.ok) throw new Error("Validation failed");
  return res.json();
}

/**
 * Fetch all scans (alias for fetchScans)
 */
export async function fetchAllScans() {
  return fetchScans();
}
