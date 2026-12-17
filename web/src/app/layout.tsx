import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VisionAudit — Unified AI Digital Audit",
  description: "Express + Next.js internal multi-channel digital presence auditor",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased">{children}</body>
    </html>
  );
}
