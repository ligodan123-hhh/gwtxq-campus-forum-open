import { Suspense } from "react";

import { StaffMfaClient } from "@/components/staff-mfa-client";

export default function StaffMfaPage() {
  return (
    <Suspense fallback={null}>
      <StaffMfaClient />
    </Suspense>
  );
}
