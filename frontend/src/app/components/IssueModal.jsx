"use client";

import { fixIssue } from "@/lib/api";
import { useState } from "react";

export default function IssueModal({ issue, onClose, onFixed }) {
  const [loading, setLoading] = useState(false);

  if (!issue) return null;

  async function handleFix() {
    try {
      setLoading(true);
      await fixIssue(issue._id);
      if (onFixed) onFixed();
      onClose();
    } catch (e) {
      alert("Failed to fix issue: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-lg w-[500px] p-6 relative">
        <button
          className="absolute top-3 right-3 text-gray-400 hover:text-gray-600"
          onClick={onClose}
        >
          ✕
        </button>

        <h2 className="text-xl font-bold mb-4">Issue Details</h2>

        <div className="space-y-2 text-sm">
          <p><span className="font-semibold">Resource:</span> {issue.resourceType} ({issue.resourceId})</p>
          <p><span className="font-semibold">Description:</span> {issue.description}</p>
          <p><span className="font-semibold">Severity:</span> {issue.severity}</p>
          <p><span className="font-semibold">Status:</span> {issue.status}</p>
          {issue.metadata && Object.keys(issue.metadata).length > 0 && (
            <div>
              <p className="font-semibold">Metadata:</p>
              <pre className="bg-gray-100 p-2 rounded text-xs overflow-x-auto">
                {JSON.stringify(issue.metadata, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end space-x-3">
          <button
            className="px-4 py-2 bg-gray-200 rounded-lg hover:bg-gray-300"
            onClick={onClose}
          >
            Close
          </button>
          <button
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            onClick={handleFix}
            disabled={loading}
          >
            {loading ? "Fixing..." : "Fix"}
          </button>
        </div>
      </div>
    </div>
  );
}
