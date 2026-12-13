import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "ReceiptIQ — AI Expense Intelligence",
  description:
    "From scattered receipts to intelligent expense reports. Multimodal AI extraction, historical currency conversion, validation, and financial exports.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full">
        <WorkspaceProvider>
          <Suspense fallback={<div className="min-h-screen bg-[#070b14]" />}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
