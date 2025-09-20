"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

export default function ChartCard({ title, data }) {
  return (
    <div className="bg-white shadow rounded-2xl p-4">
      <h2 className="text-lg font-semibold mb-4">{title}</h2>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="day" />
          <YAxis />
          <Tooltip />
          <Legend />
          <Line type="monotone" dataKey="identified" stroke="#2563eb" name="Identified" />
          <Line type="monotone" dataKey="fixed" stroke="#16a34a" name="Fixed" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
