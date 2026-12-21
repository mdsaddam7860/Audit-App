import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  FileText,
  GitCompare,
  PlusCircle,
  Sparkles,
} from "lucide-react";

const CARDS = [
  {
    href: "/audits/new",
    title: "New Audit",
    description:
      "Run a Unified 4-Channel audit across your Website, Google Business Profile, Instagram and Facebook.",
    icon: PlusCircle,
  },
  {
    href: "/audits/compare",
    title: "Compare Audits",
    description: "Inspect score deltas and side-by-side changes between audit runs.",
    icon: GitCompare,
  },
  {
    href: "/clients",
    title: "Clients",
    description: "Manage client profiles, tags, default channel targets and competitors.",
    icon: Building2,
  },
  {
    href: "/schedules",
    title: "Schedules",
    description: "Set up recurring weekly, monthly or custom audits for your clients.",
    icon: CalendarClock,
  },
] as const;

const REPORT_SECTIONS = [
  "Executive summary",
  "Scope & methodology",
  "Channel-by-channel findings",
  "Cross-channel consistency",
  "Website deep-dive",
  "Funnel consistency",
  "Priority issues",
  "Channel scorecard",
  "Action roadmap",
  "Closing note",
];

export default function HomePage() {
  return (
    <AppShell>
    <div className="max-w-5xl">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/20">
          <Sparkles className="h-5 w-5 text-sky-400" />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-white">VisionAudit</h1>
      </div>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300">
        Vision-based digital presence auditing. VisionAudit captures your live channels, reads them with
        Gemini Vision plus a live SEO crawl, and delivers a 10-section report — with a downloadable PDF —
        showing where you are losing enquiries and exactly what to fix first.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="glass-panel group rounded-2xl p-5 transition hover:border-sky-400/50"
            >
              <div className="flex items-center justify-between">
                <Icon className="h-5 w-5 text-sky-400" />
                <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-sky-300" />
              </div>
              <h2 className="mt-3 text-base font-medium text-white">{card.title}</h2>
              <p className="mt-1 text-sm text-slate-400">{card.description}</p>
            </Link>
          );
        })}
      </div>

      <section className="glass-panel mt-8 rounded-2xl p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <FileText className="h-4 w-4 text-sky-400" /> What is in every report
        </h2>
        <ol className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-300 sm:grid-cols-2">
          {REPORT_SECTIONS.map((name, i) => (
            <li key={name}>
              <span className="mr-2 font-mono text-xs text-sky-400">{String(i + 1).padStart(2, "0")}</span>
              {name}
            </li>
          ))}
        </ol>
      </section>

    </div>
    </AppShell>
  );
}
