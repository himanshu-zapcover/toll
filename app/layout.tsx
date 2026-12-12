import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Toll",
  description: "Let any web source charge AI agents per request. Powered by Stripe Billing.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
