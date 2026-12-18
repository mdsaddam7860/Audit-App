import assert from "node:assert/strict";
import { normalizeClientInput } from "../phase3/clients.js";
import { resolveCronExpression, shouldSkipForQuota } from "../phase3/schedules.js";
import { detectScoreDrop, formatSlackMessage } from "../phase3/notifications.js";
import { carryForwardChecklist } from "../phase3/checklist.js";
import {
  generateOpaqueToken,
  signWebhookPayload,
  verifyTokenHash,
  verifyWebhookSignature,
} from "../phase3/shareLinks.js";

const client = normalizeClientInput({
  name: "Acme Dental",
  tags: ["SEO", "seo", "Local"],
  competitors: ["c1", "c2", "c3", "c4"],
});
assert.equal(client.tags.length, 2);
assert.equal(client.competitors.length, 3);

assert.equal(resolveCronExpression({ frequency: "weekly" }), "0 9 * * 1");
assert.equal(
  shouldSkipForQuota({ usedAudits: 10, quotaLimit: 10, usedCostUsd: 1, costLimitUsd: 5 }).skip,
  true
);

assert.equal(detectScoreDrop(60, 75, 10), true);
const slack = formatSlackMessage({
  trigger: "audit_finished",
  message: "Done with key sk-1234567890abcdef",
});
assert.equal(JSON.stringify(slack).includes("sk-1234567890abcdef"), false);

const cf = carryForwardChecklist(
  [
    { id: "1", channel: "website", title: "Add sitemap", status: "OPEN" },
    { id: "2", channel: "instagram", title: "Add bio link", status: "IN_PROGRESS" },
  ],
  [{ channel: "website", title: "Add sitemap" }]
);
assert.deepEqual(cf.autoResolvedIds, ["1"]);
assert.equal(cf.carried.length, 1);

const tok = generateOpaqueToken("va_live_");
assert.equal(verifyTokenHash(tok.rawToken, tok.tokenHash), true);
const sig = signWebhookPayload('{"event":"audit.done"}', "whsec_test");
assert.equal(verifyWebhookSignature('{"event":"audit.done"}', "whsec_test", sig), true);

process.stdout.write("milestone7 tests passed\n");
