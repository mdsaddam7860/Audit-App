import assert from "node:assert/strict";
import { isTerminalAuditEvent, parseEventSeq } from "../events/auditEvents.js";

assert.equal(parseEventSeq(undefined), 0);
assert.equal(parseEventSeq("audit_1:1"), 1);
assert.equal(parseEventSeq("audit_1:42"), 42);
assert.equal(parseEventSeq("invalid"), 0);

assert.equal(isTerminalAuditEvent("audit_done"), true);
assert.equal(isTerminalAuditEvent("audit_failed"), true);
assert.equal(isTerminalAuditEvent("audit_cancelled"), true);
assert.equal(isTerminalAuditEvent("channel_progress"), false);
assert.equal(isTerminalAuditEvent("channel_started"), false);

process.stdout.write("sseProgress tests passed\n");
