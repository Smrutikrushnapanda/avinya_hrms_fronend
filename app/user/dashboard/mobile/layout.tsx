import type { Viewport } from "next";
import type { ReactNode } from "react";
import MobileLayoutClient from "./MobileLayoutClient";

// Single, server-rendered viewport declaration for all employee mobile pages.
// Opt in to the real gesture inset on supported browsers instead of painting
// an artificial black strip inside the app.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function MobileLayout({ children }: { children: ReactNode }) {
  return <MobileLayoutClient>{children}</MobileLayoutClient>;
}
