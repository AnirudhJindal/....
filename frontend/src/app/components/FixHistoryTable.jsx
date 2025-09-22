"use client";

export default function FixHistoryTable({ scans, onFix }) {
  const fixes = scans
    .filter((s) => s.status === "fixed" || s.status === "pending" || s.status === "unresolved")
    .slice(-5)
    .reverse();

  return (
    <div className="bg-white shadow rounded-2xl p-4 col-span-6">
      <h2 className="text-lg font-semibold mb-4">Fix History</h2>
      <table className="w-full text-sm">
        <thead className="text-gray-600 border-b">
          <tr>
            <th className="py-2 text-left">Date</th>
            <th className="py-2 text-left">Vulnerability</th>
            <th className="py-2 text-left">Status</th>
            <th className="py-2 text-left">Actions</th>
          </tr>
        </thead>
        <tbody>
          {fixes.map((f) => (
            <tr key={f._id} className="border-t">
              <td className="py-2">{new Date(f.updatedAt || f.createdAt).toLocaleDateString()}</td>
              <td className="py-2">{f.description}</td>
              <td className="py-2">
                <span
                  className={`px-2 py-0.5 rounded text-xs ${
                    f.status === "fixed"
                      ? "bg-green-100 text-green-700"
                      : "bg-yellow-100 text-yellow-700"
                  }`}
                >
                  {f.status}
                </span>
              </td>
              <td className="py-2">
                {f.status === "unresolved" && (
                  <button
                    className="text-blue-600 text-xs hover:underline"
                    onClick={() => onFix(f._id)}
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
