import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Detroit Budget Vehicle Agent",
  description: "Budget vehicle ranking dashboard for Metro Detroit car and truck searches under $3,150.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
