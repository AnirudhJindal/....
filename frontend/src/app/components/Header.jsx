"use client";

import { Search, UserCircle } from "lucide-react";

export default function Header() {
  return (
    <header className="h-16 bg-white shadow flex items-center justify-between px-6">
      {/* Search */}
      <div className="flex items-center w-1/3">
        <Search className="w-5 h-5 text-gray-400 mr-2" />
        <input
          type="text"
          placeholder="Search..."
          className="w-full bg-gray-100 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Profile */}
      <div className="flex items-center space-x-3">
        <UserCircle className="w-8 h-8 text-gray-500" />
      </div>
    </header>
  );
}
