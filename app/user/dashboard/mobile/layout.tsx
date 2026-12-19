import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import MobileLayoutClient from "./MobileLayoutClient";

// Edge-to-edge mobile PWA metadata: black-translucent removes the iOS
// translucent white status-bar blur band so each blue header fills cleanly
// behind the white status bar icons (headers pad with safe-area-inset-top).
export const metadata: Metadata = {
  appleWebApp: {
    capable: true,
    title: "Avinya HRMS",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1D4ED8" },
    { media: "(prefers-color-scheme: dark)", color: "#1E40AF" },
  ],
};

export default function MobileLayout({ children }: { children: ReactNode }) {
  return <MobileLayoutClient>{children}</MobileLayoutClient>;
}
