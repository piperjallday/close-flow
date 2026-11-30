import type { Metadata } from "next";
import "./globals.css";
import ThemeSyncProvider from "../components/ThemeSyncProvider";

export const metadata: Metadata = {
  title: "OperReach — Real Estate Lead Engine",
  description: "Automated lead capture, qualification, and speed-to-lead by Guerrido Labs.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#111315] text-white antialiased">
        <ThemeSyncProvider />
        {children}
      </body>
    </html>
  );
}