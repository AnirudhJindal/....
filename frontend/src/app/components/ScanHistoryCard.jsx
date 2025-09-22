"use client";

export default function ScanHistoryCard({ scans }) {
  const recentScans = scans.slice(-5).reverse();

  return (
    <div className="bg-white shadow rounded-2xl p-4 col-span-6">
      <h2 className="text-lg font-semibold mb-4">Recent Scans</h2>
      <table className="w-full text-sm">
        <thead className="text-gray-600 border-b">
          <tr>
            <th className="py-2 text-left">Date</th>
            <th className="py-2 text-left">Service</th>
            <th className="py-2 text-left">Status</th>
          </tr>
        </thead>
        <tbody>
          {recentScans.map((s) => (
            <tr key={s._id} className="border-t">
              <td className="py-2">{new Date(s.createdAt).toLocaleDateString()}</td>
              <td className="py-2">{s.resourceType}</td>
              <td className="py-2">
                <span
                  className={`px-2 py-0.5 rounded text-xs ${
                    s.status === "unresolved"
                      ? "bg-yellow-100 text-yellow-700"
                      : "bg-green-100 text-green-700"
                  }`}
                >
                  {s.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
