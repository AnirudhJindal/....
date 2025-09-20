"use client";

import { useEffect, useState } from "react";
import { fetchScans, triggerScan, fixIssue } from "@/lib/api";
import IssueModal from "../components/IssueModal";

export default function ScansPage() {
  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  useEffect(() => {
    loadScans();
  }, []);

  async function loadScans() {
    setLoading(true);
    try {
      const data = await fetchScans();
      setScans(data || []);
    } catch (err) {
      console.error("Error fetching scans:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleScanNow() {
    await triggerScan();
    loadScans();
  }

  async function handleFix(issueId) {
    try {
      await fixIssue(issueId);
      await loadScans();
    } catch (err) {
      console.error("Fix failed:", err);
      alert("Fix failed: " + err.message);
    }
  }

  // Apply filters + search
  const filteredScans = scans.filter((s) => {
    const matchesSearch =
      s.description.toLowerCase().includes(search.toLowerCase()) ||
      s.resourceType.toLowerCase().includes(search.toLowerCase()) ||
      s.resourceId.toLowerCase().includes(search.toLowerCase());

    const matchesSeverity =
      filterSeverity === "all" || s.severity === filterSeverity;

    const matchesStatus = filterStatus === "all" || s.status === filterStatus;

    return matchesSearch && matchesSeverity && matchesStatus;
  });

  // Pagination logic
  const totalPages = Math.ceil(filteredScans.length / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedScans = filteredScans.slice(startIndex, startIndex + pageSize);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <h1 className="text-2xl font-bold">Scans Overview</h1>
        <button
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
          onClick={handleScanNow}
        >
          Scan Now
        </button>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-wrap items-center gap-4 bg-white shadow p-4 rounded-2xl">
        {/* Search */}
        <input
          type="text"
          placeholder="Search by description, resource, ID..."
          className="border rounded-lg px-3 py-2 w-full md:w-1/3"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {/* Severity Filter */}
        <select
          className="border rounded-lg px-3 py-2"
          value={filterSeverity}
          onChange={(e) => {
            setFilterSeverity(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
        </select>

        {/* Status Filter */}
        <select
          className="border rounded-lg px-3 py-2"
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="all">All Statuses</option>
          <option value="unresolved">Unresolved</option>
          <option value="fixed">Fixed</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {/* Scans Table */}
      <div className="bg-white shadow rounded-2xl p-4 overflow-x-auto">
        {loading ? (
          <p className="text-gray-500">Loading scans...</p>
        ) : paginatedScans.length === 0 ? (
          <p className="text-gray-500">No scans found</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-gray-600 border-b">
              <tr>
                <th className="py-2 text-left">Date</th>
                <th className="py-2 text-left">Resource</th>
                <th className="py-2 text-left">Description</th>
                <th className="py-2 text-left">Severity</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedScans.map((s) => (
                <tr key={s._id} className="border-t">
                  <td className="py-2">
                    {new Date(s.createdAt).toLocaleDateString()}
                  </td>
                  <td className="py-2">{s.resourceType}</td>
                  <td className="py-2">{s.description}</td>
                  <td className="py-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs ${
                        s.severity === "critical"
                          ? "bg-red-100 text-red-700"
                          : s.severity === "high"
                          ? "bg-orange-100 text-orange-700"
                          : "bg-yellow-100 text-yellow-700"
                      }`}
                    >
                      {s.severity}
                    </span>
                  </td>
                  <td className="py-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs ${
                        s.status === "unresolved"
                          ? "bg-yellow-100 text-yellow-700"
                          : s.status === "fixed"
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-200 text-gray-700"
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="py-2 space-x-2">
                    {s.status === "unresolved" && (
                      <button
                        className="text-blue-600 text-xs hover:underline"
                        onClick={() => handleFix(s._id)}
                      >
                        Fix
                      </button>
                    )}
                    <button
                      className="text-gray-600 text-xs hover:underline"
                      onClick={() => setSelected(s)}
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Pagination Controls */}
        <div className="flex justify-between items-center mt-4">
          <p className="text-sm text-gray-600">
            Page {currentPage} of {totalPages}
          </p>
          <div className="space-x-2">
            <button
              className="px-3 py-1 bg-gray-200 rounded disabled:opacity-50"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
            >
              Prev
            </button>
            <button
              className="px-3 py-1 bg-gray-200 rounded disabled:opacity-50"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Details Modal */}
      {selected && (
        <IssueModal
          issue={selected}
          onClose={() => setSelected(null)}
          onFix={handleFix}
        />
      )}
    </div>
  );
}
