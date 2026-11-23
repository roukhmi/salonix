import { afterAll } from "vitest";
import { skipQueuedTestEmails } from "../helpers/db";

// After every test file: leave no queued test e-mails behind in the shared outbox (see
// skipQueuedTestEmails). Assertions on outbox rows run inside the tests, before this hook.
afterAll(async () => {
  await skipQueuedTestEmails();
});
