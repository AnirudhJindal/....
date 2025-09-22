import "./globals.css";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import { Toaster } from "react-hot-toast";

export const metadata = {
  title: "AutoShield",
  description: "AWS Security Misconfigurations Dashboard",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="flex h-screen bg-gray-50 text-gray-900">
        {/* Sidebar */}
        <Sidebar />

        {/* Main Content */}
        <div className="flex flex-col flex-1">
          <Header />
          <main className="flex-1 overflow-y-auto p-6">{children}</main>
        </div>

        {/* Toast notifications */}
        <Toaster position="top-right" reverseOrder={false} />
      </body>
    </html>
  );
}
