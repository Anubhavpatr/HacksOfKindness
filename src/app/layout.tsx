import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Relay — One handover. Coordinated care.",
  description: "A synthetic-data prototype exploring coordinated rural patient transfers. Clinical and transport decisions remain human-controlled.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
