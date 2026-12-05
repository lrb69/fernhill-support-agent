import type { Metadata } from "next";
import { Young_Serif, Hanken_Grotesk } from "next/font/google";

// Display: a soft, slightly quirky serif that suits a handmade-goods shop.
// Body: a clean grotesk that stays readable at chat sizes.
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
  title: "Chat | Fernhill Goods",
};

export default function WidgetLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${body.variable}`}>{children}</div>;
}
