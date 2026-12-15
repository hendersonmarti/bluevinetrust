import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import { Toaster } from "@/components/toast";
import "./globals.css";

const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-poppins", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Bluevine Trust", template: "%s | Bluevine Trust" },
  description: "Cryptocurrency investment plans with clear terms, stated risks and a permanent record of every transaction.",
};
export const viewport: Viewport = { themeColor: "#1f3fd6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={poppins.variable} data-scroll-behavior="smooth">
      <body>
        <Toaster>{children}</Toaster>
      </body>
    </html>
  );
}
