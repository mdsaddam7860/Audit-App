import { redirect } from "next/navigation";

// web/src/app/page.tsx
import Link from "next/link";

const CARDS = [
  {
    href: "/audits/new",
    title: "New Audit",
    description: "Run a new unified or single-channel digital presence audit.",
  },
  {
    href: "/audits/compare",
    title: "Compare Audits",
    description: "Inspect score deltas and side-by-side changes across runs.",
  },
  {
    href: "/clients",
    title: "Clients",
    description:
      "Manage client profiles, tags, default targets, and competitors.",
  },
  {
    href: "/schedules",
    title: "Schedules",
    description:
      "Configure recurring weekly, monthly, or custom audit schedules.",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">VisionAudit</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Multi-channel digital presence auditing, client management, and
        scheduled reporting.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {CARDS.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="rounded-lg border border-neutral-200 p-5 transition hover:border-neutral-400"
          >
            <h2 className="text-base font-medium">{card.title}</h2>
            <p className="mt-1 text-sm text-neutral-600">{card.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
