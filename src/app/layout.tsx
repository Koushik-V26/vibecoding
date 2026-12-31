import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Green Services Assistant (PS075)",
  description:
    "Make every green choice count. Discover fictional local recycling points, composting hubs, and accessible parks in Visakhapatnam with GreenFlex AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans bg-[#f6f8f5] text-stone-900 antialiased">
        {children}
      </body>
    </html>
  );
}
