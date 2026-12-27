import { VerificationClient } from "@/components/verification-client";
import { MockVerificationClient } from "@/components/mock-verification-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default function VerificationPage() {
  return isDatabaseConfigured() ? (
    <VerificationClient />
  ) : <MockVerificationClient />;
}
