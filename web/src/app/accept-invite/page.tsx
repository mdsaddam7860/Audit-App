"use client";

import React, { Suspense, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { useSearchParams } from "next/navigation";
function AcceptInviteContent() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(() => searchParams.get("token") ?? "");

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token.trim()) {
      setError("Invite token is missing.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/auth/accept-invite", {
        method: "POST",
        body: JSON.stringify({
          token: token.trim(),
          name: name.trim(),
          password,
        }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invite");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md p-6 text-slate-100">
      <div className="rounded-lg border border-slate-800 bg-slate-950 p-6">
        <h1 className="text-lg font-semibold text-white">Accept Invitation</h1>
        {done ? (
          <p className="mt-3 text-sm text-emerald-300">
            Account activated. You can now sign in with your new password.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="invite-name"
                className="block text-xs text-slate-300"
              >
                Full Name
              </label>
              <input
                id="invite-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label
                htmlFor="invite-password"
                className="block text-xs text-slate-300"
              >
                Set Password
              </label>
              <input
                id="invite-password"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            {error && (
              <div role="alert" className="text-xs text-rose-400">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-50"
            >
              {submitting ? "Activating..." : "Activate Account"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
export default function AcceptInvitePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-400">Loading invite...</div>
      }
    >
      <AcceptInviteContent />
    </Suspense>
  );
}
