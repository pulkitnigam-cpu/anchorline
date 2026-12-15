import type { Metadata, Viewport } from "next";
import "@fontsource-variable/instrument-sans";
import "@fontsource/young-serif";
import "./globals.css";
import { MotionProvider } from "@/components/motion";

export const metadata: Metadata = {
  title: { default: "Anchorline Capital", template: "Anchorline Capital · %s" },
  description: "Anchorline Capital: an AI paper-trading pilot for a family office. Every trade explained.",
  icons: { icon: "/favicon.svg" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fbfcfd" }, { media: "(prefers-color-scheme: dark)", color: "#090f19" }] };
const themeScript = `try{var t=localStorage.getItem("al-theme");if(t==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><MotionProvider>{children}</MotionProvider></body>
    </html>
  );
}
