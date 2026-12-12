import type { Metadata } from "next";

import { TestOrdersWorkspace } from "@/components/test-orders/TestOrdersWorkspace";

export const metadata: Metadata = { title: "Test Orders" };

export default function TestOrdersPage() {
  return <TestOrdersWorkspace />;
}
