import type { Metadata } from "next";
import "./globals.css";
import ThemeSyncProvider from "../components/ThemeSyncProvider";

export const metadata: Metadata = {
  title: "OperReach — Real Estate Lead Engine",
  description: "Automated lead capture, qualification, and speed-to-lead by Guerrido Labs.",
  icons: {
    icon: [
      { url: "/favicon-32x32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/operreach-icon.png?v=2", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon-32x32.png?v=2",
    apple: [{ url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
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