export type LegalOwnerFacts = {
  operatorName: string | null;
  contactEmail: string | null;
  serviceRegion: string | null;
  complaintChannel: string | null;
};

export function legalOwnerFacts(env: Record<string, string | undefined> = process.env): LegalOwnerFacts {
  return {
    operatorName: env.LEGAL_OPERATOR_NAME?.trim() || null,
    contactEmail: env.LEGAL_CONTACT_EMAIL?.trim() || null,
    serviceRegion: env.LEGAL_SERVICE_REGION?.trim() || null,
    complaintChannel: env.LEGAL_COMPLAINT_CHANNEL?.trim() || null,
  };
}

export function missingLegalOwnerFacts(env: Record<string, string | undefined> = process.env) {
  const facts = legalOwnerFacts(env);
  return (Object.entries(facts) as Array<[keyof LegalOwnerFacts, string | null]>)
    .filter(([, value]) => !value)
    .map(([key]) => key);
}

export const LEGAL_FRAMEWORK_VERSION = "2026-08-round-a";
