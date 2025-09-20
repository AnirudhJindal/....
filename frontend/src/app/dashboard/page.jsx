"use client";

import { useEffect, useState } from "react";
import { fetchScans, triggerScan, fixIssue } from "@/lib/api";
import Vulnerability from "../components/VulnerabilityCard";
import ChartCard from "../components/ChartCard";
import ScanHistoryCard from "../components/ScanHistoryCard";
import FixHistoryTable from "../components/FixHistoryTable";
import IssueModal from "../components/IssueModal";

import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [scans, setScans] = useState([]);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    loadScans();
  }, []);

  async function loadScans() {
    try {
      setLoading(true);
      const data = await fetchScans();
      setScans(data || []);
    } catch (e) {
      console.error("Error loading scans:", e);
    } finally {
      setLoading(false);
    }
  }

  async function handleScanAgain() {
    await triggerScan();
    loadScans();
  }

  async function handleFix(issueId) {
    await fixIssue(issueId);
    loadScans();
  }

  // Vulnerability counts
  const vulnCounts = {
    critical: scans.filter((s) => s.severity === "critical" && s.status === "unresolved").length,
    high: scans.filter((s) => s.severity === "high" && s.status === "unresolved").length,
    medium: scans.filter((s) => s.severity === "medium" && s.status === "unresolved").length,
  };

  // Line chart (Identified vs Fixed per day)
  const chartData = Object.values(
    scans.reduce((acc, s) => {
      const day = new Date(s.createdAt).toLocaleDateString();
      if (!acc[day]) acc[day] = { day, identified: 0, fixed: 0 };
      if (s.status === "unresolved") acc[day].identified++;
      if (s.status === "fixed") acc[day].fixed++;
      return acc;
    }, {})
  );

  // Pie chart (severity distribution)
  const pieData = [
    { name: "Critical", value: vulnCounts.critical },
    { name: "High", value: vulnCounts.high },
    { name: "Medium", value: vulnCounts.medium },
  ];
  const COLORS = ["#dc2626", "#f97316", "#facc15"];

  // Bar chart (status distribution)
  const barData = [
    { name: "Unresolved", value: scans.filter((s) => s.status === "unresolved").length },
    { name: "Fixed", value: scans.filter((s) => s.status === "fixed").length },
    { name: "Pending", value: scans.filter((s) => s.status === "pending").length },
  ];

  return (
    <div className="space-y-6">
      {/* Top Row */}
      <div className="grid grid-cols-12 gap-6">
        <Vulnerability counts={vulnCounts} onScan={handleScanAgain} />
        <div className="col-span-9">
          <ChartCard title="Index for Infosec" data={chartData} />
        </div>
      </div>

      {/* Middle Row */}
      <div className="grid grid-cols-12 gap-6">
        <ScanHistoryCard scans={scans} />
        <FixHistoryTable scans={scans} onFix={handleFix} />
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-12 gap-6">
        {/* Pie Chart */}
        <div className="bg-white shadow rounded-2xl p-4 col-span-6">
          <h2 className="text-lg font-semibold mb-4">Severity Distribution</h2>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>
                {pieData.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Bar Chart */}
        <div className="bg-white shadow rounded-2xl p-4 col-span-6">
          <h2 className="text-lg font-semibold mb-4">Status Distribution</h2>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={barData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="value" fill="#2563eb" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Modal */}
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
