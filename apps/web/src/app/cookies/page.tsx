import { ArrowLeft, Cookie, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ScalePodsFooter } from "@/components/shared/ScalePodsFooter";
import { COOKIE_POLICY } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Cookie Policy | ScalePods",
  description:
    "Learn how ScalePods Hiring SaaS uses strictly necessary cookies and privacy-first first-party analytics.",
};

export default function CookiePolicyPage() {
  const doc = COOKIE_POLICY;

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 antialiased selection:bg-blue-500 selection:text-white">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#090d16]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Link href="/auth" className="flex items-center gap-3 group">
            <img
              src="/brand/scalepods-navbar-logo.png"
              alt="ScalePods"
              className="h-8 w-auto object-contain brightness-0 invert drop-shadow-[0_0_8px_rgba(255,255,255,0.3)]"
            />
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/privacy"
              className="text-xs font-semibold text-slate-400 hover:text-white transition"
            >
              Privacy Policy
            </Link>
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600/20 border border-blue-500/30 px-3 py-1.5 text-xs font-semibold text-blue-400 hover:bg-blue-600/30 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to App</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-16">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3.5 py-1 text-xs font-semibold text-blue-400">
          <Cookie className="h-3.5 w-3.5" />
          <span>ScalePods Legal Document</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white mb-3">
          {doc.title}
        </h1>
        <p className="text-sm text-slate-400 mb-8">Last updated on {doc.lastUpdated}</p>

        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-300 leading-relaxed mb-12">
          {doc.intro}
        </div>

        <div className="space-y-10">
          {doc.sections.map((section) => (
            <section key={section.title} className="space-y-3">
              <h2 className="text-xl font-bold text-white tracking-tight">{section.title}</h2>

              {section.subsections?.map((sub) => (
                <div key={sub.title} className="pl-4 border-l border-white/15 space-y-1.5 my-3">
                  <h3 className="text-base font-semibold text-blue-300">{sub.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{sub.content}</p>
                </div>
              ))}

              {section.paragraphs?.map((p) => (
                <p key={p} className="text-sm text-slate-300 leading-relaxed">
                  {p}
                </p>
              ))}

              {section.listItems && (
                <ul className="space-y-2 pl-5 list-disc text-sm text-slate-300 marker:text-blue-400">
                  {section.listItems.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="mt-14 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-blue-400">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Questions about cookies?</h3>
              <p className="text-xs text-slate-400">
                Reach out to our privacy team at{" "}
                <a
                  href={`mailto:${doc.contactEmail}`}
                  className="text-blue-400 underline hover:text-blue-300"
                >
                  {doc.contactEmail}
                </a>
              </p>
            </div>
          </div>
        </div>
      </main>

      <ScalePodsFooter />
    </div>
  );
}
