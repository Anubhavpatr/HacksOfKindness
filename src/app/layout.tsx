import type { Metadata } from "next";
import "./globals.css";
import { Navigation } from "@/components/app/navigation";

export const metadata: Metadata = {
  title: "Relay — One handover. Coordinated care.",
  description: "A synthetic-data prototype exploring coordinated rural patient transfers. Clinical and transport decisions remain human-controlled.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className="h-full antialiased">
      <body className="min-h-full">
        <Navigation />
        <main id="main-content" className="mx-auto max-w-6xl px-5 py-8 sm:px-10 sm:py-10">
          <p className="mb-8 rounded-lg border border-[#bccfc1] bg-[#edf2e8] px-4 py-3 text-sm leading-6"><strong>Synthetic-data demonstration · Local use only.</strong> Fictional information only. All acknowledgements are simulated; no real transport is authorized.</p>
          {children}
        </main>
        <footer className="mx-auto max-w-6xl border-t border-[#d8e1d9] px-5 py-6 text-xs text-[#4b6256] sm:px-10">Relay · Human-controlled decisions. Not for clinical use.</footer>
      </body>
    </html>
  );
}
