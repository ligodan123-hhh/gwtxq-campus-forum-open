import { MockVerificationClient } from "@/components/mock-verification-client";
import { VerificationClient } from "@/components/verification-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default function IdentityRecognitionPage() {
  return isDatabaseConfigured() ? <VerificationClient /> : <MockVerificationClient />;
}
