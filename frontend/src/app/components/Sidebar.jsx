"use client";

import { Shield, LayoutDashboard, FileText, ServerCog, Users, Bot } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scans", label: "Scans", icon: ServerCog },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/iam", label: "IAM", icon: Users },
  { href: "http://localhost:5173/", label: "ShieldAI", icon: Bot, external: true }, // mark external
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 bg-white shadow-lg flex flex-col">
      {/* Logo */}
      <div className="h-16 flex items-center px-6 border-b border-gray-200">
        <Shield className="text-blue-600 mr-2" />
        <span className="font-bold text-lg text-gray-800">AutoShield</span>
      </div>

      {/* Nav Links */}
      <nav className="flex-1 px-4 py-6 space-y-2">
        {navItems.map(({ href, label, icon: Icon, external }) => {
          const active = !external && pathname.startsWith(href);

          const classes = `flex items-center px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            active
              ? "bg-blue-100 text-blue-700"
              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          }`;

          return external ? (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={classes}
            >
              <Icon className="w-5 h-5 mr-3" />
              {label}
            </a>
          ) : (
            <Link key={href} href={href} className={classes}>
              <Icon className="w-5 h-5 mr-3" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
