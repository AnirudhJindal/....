"use client";

import { useEffect, useState } from "react";
import { fetchScans } from "@/lib/api";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar
} from "recharts";
import jsPDF from "jspdf";
import "jspdf-autotable";

export default function ReportsPage() {
  const [scans, setScans] = useState([]);
  const [filteredScans, setFilteredScans] = useState([]);
  const [dateFilter, setDateFilter] = useState("all"); // all | 7 | 30 | custom
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [severityFilter, setSeverityFilter] = useState("all"); // all | critical | high | medium

  useEffect(() => {
    loadScans();
  }, []);

  useEffect(() => {
    applyFilter();
  }, [scans, dateFilter, customRange, severityFilter]);

  async function loadScans() {
    const data = await fetchScans();
    setScans(data || []);
  }

  function applyFilter() {
    let filtered = [...scans];

    // Date filtering
    if (dateFilter !== "all") {
      const now = new Date();
      let fromDate = null;

      if (dateFilter === "7") {
        fromDate = new Date(now.setDate(now.getDate() - 7));
      } else if (dateFilter === "30") {
        fromDate = new Date(now.setDate(now.getDate() - 30));
      } else if (dateFilter === "custom" && customRange.from && customRange.to) {
        fromDate = new Date(customRange.from);
        const toDate = new Date(customRange.to);
        filtered = filtered.filter((s) => {
          const d = new Date(s.createdAt);
          return d >= fromDate && d <= toDate;
        });
      }

      if (fromDate && dateFilter !== "custom") {
        filtered = filtered.filter((s) => new Date(s.createdAt) >= fromDate);
      }
    }

    // Severity filtering
    if (severityFilter !== "all") {
      filtered = filtered.filter((s) => s.severity === severityFilter);
    }

    setFilteredScans(filtered);
  }

  // --- Summary stats ---
  const totalScans = filteredScans.length;
  const totalIssues = filteredScans.filter((s) => s.status === "unresolved" || s.status === "fixed").length;
  const totalFixed = filteredScans.filter((s) => s.status === "fixed").length;
  const fixRate = totalIssues > 0 ? Math.round((totalFixed / totalIssues) * 100) : 0;

  // --- Chart data ---
  const trendData = Object.values(
    filteredScans.reduce((acc, s) => {
      const day = new Date(s.createdAt).toLocaleDateString();
      if (!acc[day]) acc[day] = { day, identified: 0, fixed: 0 };
      if (s.status === "unresolved") acc[day].identified++;
      if (s.status === "fixed") acc[day].fixed++;
      return acc;
    }, {})
  );

  const severityData = [
    { name: "Critical", value: filteredScans.filter((s) => s.severity === "critical").length },
    { name: "High", value: filteredScans.filter((s) => s.severity === "high").length },
    { name: "Medium", value: filteredScans.filter((s) => s.severity === "medium").length },
  ];
  const COLORS = ["#dc2626", "#f97316", "#facc15"];

  const typeData = Object.values(
    filteredScans.reduce((acc, s) => {
      if (!acc[s.resourceType]) acc[s.resourceType] = { type: s.resourceType, count: 0 };
      acc[s.resourceType].count++;
      return acc;
    }, {})
  );

  // --- Export PDF ---
  function exportPDF() {
    const doc = new jsPDF();
    doc.text("AutoShield Security Report", 14, 16);

    doc.autoTable({
      startY: 25,
      head: [["Date", "Resource", "Resource ID", "Severity", "Status", "Description"]],
      body: filteredScans.map((s) => [
        new Date(s.createdAt).toLocaleDateString(),
        s.resourceType,
        s.resourceId,
        s.severity,
        s.status,
        s.description,
      ]),
    });

    doc.save("autoshield-report.pdf");
  }

  // --- Export CSV ---
  function exportCSV() {
    const headers = ["Date", "Resource", "Resource ID", "Severity", "Status", "Description"];
    const rows = filteredScans.map((s) => [
      new Date(s.createdAt).toLocaleDateString(),
      s.resourceType,
      s.resourceId,
      s.severity,
      s.status,
      s.description,
    ]);

    let csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].map((e) => e.join(",")).join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", "autoshield-report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Security Reports</h1>
        <div className="space-x-2">
          <button onClick={exportPDF} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700">
            Export PDF
          </button>
          <button onClick={exportCSV} className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4 bg-white shadow rounded-2xl p-4">
        {/* Date filter */}
        <div className="flex items-center space-x-2">
          <label className="font-medium">Date:</label>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="border rounded-lg p-2"
          >
            <option value="all">All</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>
          {dateFilter === "custom" && (
            <div className="flex items-center space-x-2">
              <input
                type="date"
                value={customRange.from}
                onChange={(e) => setCustomRange({ ...customRange, from: e.target.value })}
                className="border rounded-lg p-2"
              />
              <input
                type="date"
                value={customRange.to}
                onChange={(e) => setCustomRange({ ...customRange, to: e.target.value })}
                className="border rounded-lg p-2"
              />
            </div>
          )}
        </div>

        {/* Severity filter */}
        <div className="flex items-center space-x-2">
          <label className="font-medium">Severity:</label>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="border rounded-lg p-2"
          >
            <option value="all">All</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-6">
        <Card title="Total Scans" value={totalScans} />
        <Card title="Total Issues" value={totalIssues} />
        <Card title="Issues Fixed" value={totalFixed} />
        <Card title="Fix Success Rate" value={`${fixRate}%`} />
      </div>

      {/* Trends */}
      <div className="bg-white shadow rounded-2xl p-4">
        <h2 className="text-lg font-semibold mb-4">Issues Over Time</h2>
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="day" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="identified" stroke="#2563eb" />
            <Line type="monotone" dataKey="fixed" stroke="#16a34a" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Distribution */}
      <div className="grid grid-cols-2 gap-6">
        <div className="bg-white shadow rounded-2xl p-4">
          <h2 className="text-lg font-semibold mb-4">By Severity</h2>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie data={severityData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                {severityData.map((entry, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white shadow rounded-2xl p-4">
          <h2 className="text-lg font-semibold mb-4">By Resource Type</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={typeData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="count" fill="#2563eb" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Report Table */}
      <div className="bg-white shadow rounded-2xl p-4">
        <h2 className="text-lg font-semibold mb-4">Detailed Report</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b">
              <th className="py-2">Date</th>
              <th>Resource</th>
              <th>Resource ID</th>
              <th>Severity</th>
              <th>Status</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {filteredScans.map((s) => (
              <tr key={s._id} className="border-b hover:bg-gray-50">
                <td>{new Date(s.createdAt).toLocaleDateString()}</td>
                <td>{s.resourceType}</td>
                <td>{s.resourceId}</td>
                <td>{s.severity}</td>
                <td>{s.status}</td>
                <td>{s.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ title, value }) {
  return (
    <div className="bg-white shadow rounded-2xl p-4 flex flex-col">
      <h3 className="text-sm font-medium text-gray-500">{title}</h3>
      <p className="text-2xl font-bold mt-2">{value}</p>
    </div>
  );
}
