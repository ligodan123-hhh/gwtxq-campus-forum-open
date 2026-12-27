export function testCodesEnabled() {
  if (process.env.ENABLE_TEST_CODES !== "true") return false;
  if (process.env.NODE_ENV !== "production") return true;

  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  return (
    process.env.E2E_TEST_MODE === "true" &&
    Boolean(testDatabaseUrl) &&
    process.env.DATABASE_URL === testDatabaseUrl
  );
}
