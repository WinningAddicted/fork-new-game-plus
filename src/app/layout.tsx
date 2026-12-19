import type { Metadata, Viewport } from "next";
import "@fontsource-variable/grenze-gotisch/index.css";
import "@fontsource/alegreya-sans/latin-400.css";
import "@fontsource/alegreya-sans/latin-500.css";
import "@fontsource/alegreya-sans/latin-700.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "FORK: NEW GAME+",
  description: "Turn a year of real records into an evidence-backed story, test other choices, and plan a better year.",
};

export const viewport: Viewport = { themeColor: "#101a36", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
