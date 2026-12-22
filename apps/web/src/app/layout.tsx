import type { Metadata } from "next";
import { Geist } from "next/font/google";
import type { ReactNode } from "react";

import { ScreenTransition } from "@/components/layout/ScreenTransition";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { DeliveryDraftProvider } from "@/hooks/use-delivery-draft";

import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "Smart Delivery",
    template: "%s | Smart Delivery",
  },
  description:
    "Choose a restaurant and a dish, and get an estimated food delivery time.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={geist.variable}>
      <body>
        <DeliveryDraftProvider>
          <div className="page-shell">
            <SiteHeader />
            <main id="main-content" className="main-content" tabIndex={-1}>
              {children}
            </main>
            <ScreenTransition />
            <SiteFooter />
          </div>
        </DeliveryDraftProvider>
      </body>
    </html>
  );
}
