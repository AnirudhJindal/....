"use client";

import { useEffect, useState } from "react";
import { fetchScans, triggerScan, fixIssue } from "@/lib/api";

export default function IamPage() {
  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState(null);

  useEffect(() => {
    loadScans();
  }, []);

  async function loadScans() {
    setLoading(true);
    const data = await fetchScans();
    setScans(data || []);
    setLoading(false);
  }

  async function handleScanIAM() {
    await triggerScan("iam"); // backend route that triggers IAM scans
    loadScans();
  }

  async function handleFix(issueId) {
    await fixIssue(issueId);
    loadScans();
  }

  // --- Group IAM-related scans ---
  const mfaIssues = scans.filter((s) => s.issueId.startsWith("IAM-MFA"));
  const adminIssues = scans.filter((s) => s.issueId.startsWith("IAM-ADMIN"));
  const accessKeyIssues = scans.filter((s) => s.issueId.startsWith("IAM-ACCESSKEY"));
  const rootIssues = scans.filter((s) => s.issueId.startsWith("IAM-ROOT"));
  const passwordPolicyIssues = scans.filter(
    (s) =>
      s.issueId.startsWith("IAM-WEAK-PASSWORD-POLICY") ||
      s.issueId.startsWith("IAM-NO-PASSWORD-POLICY")
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">IAM Security</h1>
        <button
          onClick={handleScanIAM}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
        >
          Run IAM Scans
        </button>
      </div>

      {/* Quick Overview */}
      <div className="grid grid-cols-5 gap-4">
        <Card title="MFA Missing" value={mfaIssues.length} />
        <Card title="Admin Access" value={adminIssues.length} />
        <Card title="Old Keys" value={accessKeyIssues.length} />
        <Card title="Root Issues" value={rootIssues.length} />
        <Card title="Weak Password Policy" value={passwordPolicyIssues.length} />
      </div>

      {/* MFA Issues */}
      <Section
        title="IAM Users Without MFA"
        issues={mfaIssues}
        onFix={handleFix}
        onView={setSelectedIssue}
      />

      {/* Admin Access */}
      <Section
        title="IAM Users / Roles with Admin Access"
        issues={adminIssues}
        onFix={handleFix}
        onView={setSelectedIssue}
      />

      {/* Old Access Keys */}
      <Section
        title="Old IAM Access Keys"
        issues={accessKeyIssues}
        onFix={handleFix}
        onView={setSelectedIssue}
      />

      {/* Root Issues */}
      <Section
        title="Root Account Issues"
        issues={rootIssues}
        onFix={handleFix}
        onView={setSelectedIssue}
      />

      {/* Password Policy */}
      <Section
        title="Weak / Missing Password Policy"
        issues={passwordPolicyIssues}
        onFix={handleFix}
        onView={setSelectedIssue}
      />

      {/* Modal for Issue Details */}
      {selectedIssue && (
        <Modal onClose={() => setSelectedIssue(null)}>
          <h2 className="text-xl font-bold mb-4">Issue Details</h2>
          <p><strong>Issue ID:</strong> {selectedIssue.issueId}</p>
          <p><strong>Resource:</strong> {selectedIssue.resourceId}</p>
          <p><strong>Type:</strong> {selectedIssue.resourceType}</p>
          <p><strong>Description:</strong> {selectedIssue.description}</p>
          <p><strong>Severity:</strong> {selectedIssue.severity}</p>
          <p><strong>Status:</strong> {selectedIssue.status}</p>
          {selectedIssue.remediation && (
            <p><strong>Remediation:</strong> {JSON.stringify(selectedIssue.remediation)}</p>
          )}
          {selectedIssue.validation && (
            <p><strong>Validation:</strong> {JSON.stringify(selectedIssue.validation)}</p>
          )}
        </Modal>
      )}
    </div>
  );
}

function Card({ title, value }) {
  return (
    <div className="bg-white shadow rounded-2xl p-4 text-center">
      <h3 className="text-sm font-medium text-gray-500">{title}</h3>
      <p className="text-2xl font-bold mt-2">{value}</p>
    </div>
  );
}

function Section({ title, issues, onFix, onView }) {
  if (issues.length === 0) return null;

  return (
    <div className="bg-white shadow rounded-2xl p-4">
      <h2 className="text-lg font-semibold mb-4">{title}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left border-b">
            <th className="py-2">Date</th>
            <th>Resource</th>
            <th>Description</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {issues.map((issue) => (
            <tr key={issue._id} className="border-b">
              <td className="py-2">
                {new Date(issue.createdAt).toLocaleDateString()}
              </td>
              <td>{issue.resourceId}</td>
              <td>{issue.description}</td>
              <td>
                <span
                  className={`px-2 py-0.5 rounded text-xs ${
                    issue.status === "unresolved"
                      ? "bg-yellow-100 text-yellow-700"
                      : "bg-green-100 text-green-700"
                  }`}
                >
                  {issue.status}
                </span>
              </td>
              <td className="space-x-2">
                <button
                  className="text-blue-600 text-xs hover:underline"
                  onClick={() => onView(issue)}
                >
                  View
                </button>
                {issue.status === "unresolved" && (
                  <button
                    className="text-green-600 text-xs hover:underline"
                    onClick={() => onFix(issue._id)}
                  >
                    Fix
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Modal({ children, onClose }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center z-50">
      {/* Blur background */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose}></div>

      {/* Modal box */}
      <div className="relative bg-white rounded-xl shadow-lg p-6 w-full max-w-lg z-10">
        <button
          onClick={onClose}
          className="absolute top-2 right-2 text-gray-500 hover:text-gray-800"
        >
          ✕
        </button>
        {children}
      </div>
    </div>
  );
}
