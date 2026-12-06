"use client";

import { Suspense } from "react";
import { Sidebar } from "./sidebar";
import { PageHeader } from "./page-header";
import { ChanakyaDock } from "./chanakya-dock";
import { MobileTabs } from "./mobile-tabs";
import { DocumentsProvider } from "./documents-provider";

/**
 * Three columns: sidebar → main → optional Chanakya dock. The main column is
 * `min-w-0` so its auto-fit rows reflow rather than overflow when the dock opens.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <DocumentsProvider>
      <div className="flex min-h-screen w-full">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col pt-14 lg:pt-0">
          <Suspense fallback={<div className="h-[58px] shrink-0" />}>
            <PageHeader />
          </Suspense>
          {/* pb clears the fixed mobile tab bar; removed once the sidebar is visible */}
          <div className="flex-1 p-4 pb-24 sm:p-6 lg:pb-6">{children}</div>
        </main>
        <ChanakyaDock />
        <MobileTabs />
      </div>
    </DocumentsProvider>
  );
}
