import type { Metadata } from "next";
import { Young_Serif, Hanken_Grotesk } from "next/font/google";

const display = Young_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
});

const body = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Inbox | Fernhill Goods",
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${body.variable}`}>{children}</div>;
}
