import type { Metadata } from "next";
import Link from "next/link";
import { Young_Serif, Hanken_Grotesk } from "next/font/google";

const display = Young_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
});

const body = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Fernhill Support Agent",
  description:
    "An AI customer support agent that answers from a help center with sources, and hands off to a person with a summary and a drafted reply.",
  openGraph: {
    title: "Fernhill Support Agent",
    description:
      "An AI customer support agent that answers from a help center with sources, and hands off to a person with a summary and a drafted reply.",
    type: "website",
  },
};

const GITHUB_URL = "https://github.com/lrb69/fernhill-support-agent";

// Speckled-glaze texture, drawn with plain CSS dots (same as the chat header).
const SPECKLE = {
  backgroundImage: [
    "radial-gradient(circle at 12% 30%, #A9C4B4 0 1.5px, transparent 2px)",
    "radial-gradient(circle at 70% 60%, #A9C4B4 0 1px, transparent 1.5px)",
    "radial-gradient(circle at 40% 80%, #DCE8E0 0 1px, transparent 1.5px)",
    "radial-gradient(circle at 88% 20%, #DCE8E0 0 1.5px, transparent 2px)",
  ].join(", "),
  backgroundSize: "97px 61px, 53px 71px, 79px 43px, 131px 89px",
};

const STEPS = [
  {
    title: "Find the right help articles.",
    text: "The question is matched against 19 help-center articles stored as vectors in Postgres.",
  },
  {
    title: "Answer only from what was found.",
    text: "Gemini replies as structured JSON: its answer, a confidence score, and flags for an upset customer, a request for a person, or a decision that needs an agent.",
  },
  {
    title: "Let plain code decide who handles it.",
    text: "Fixed rules, not the model, choose between answering and handing off. A handoff creates a ticket with a summary and a drafted reply.",
  },
];

export default function Home() {
  return (
    <div
      className={`${display.variable} ${body.variable} min-h-screen bg-[#F5F6F3] font-[family-name:var(--font-body)] text-[#17202E]`}
    >
      <div className="bg-[#1E3F8A] text-white" style={SPECKLE}>
        <div className="mx-auto max-w-6xl px-6 pb-16 pt-6 lg:pb-24">
          <div className="flex items-center justify-between">
            <span className="font-[family-name:var(--font-display)] text-xl">Fernhill Support Agent</span>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/40 px-4 py-1.5 text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              View the code
            </a>
          </div>

          <div className="mt-14 grid gap-12 lg:mt-20 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-4xl leading-[1.1] sm:text-5xl">
                A support agent that knows when to hand off to a person.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#DCE8E0]">
                Fernhill Goods is a made-up shop that sells ceramics, candles and linen. Its assistant answers from the
                help center and shows its sources. When it is unsure, or the customer needs a decision from a person, it
                passes the chat to a human with a summary and a drafted reply.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/widget"
                  className="rounded-xl bg-white px-6 py-3 font-medium text-[#1E3F8A] hover:bg-[#EEF4F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Try the chat
                </Link>
                <Link
                  href="/dashboard"
                  className="rounded-xl border border-white/50 px-6 py-3 font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Agent inbox
                </Link>
              </div>
              <p className="mt-3 text-sm text-[#DCE8E0]">The inbox needs a team passcode, available on request.</p>
            </div>

            <figure>
              <div className="rounded-[22px] bg-white p-5 text-[#17202E] shadow-[0_24px_60px_-28px_rgba(10,20,50,0.6)]">
                <div className="flex flex-col gap-3">
                  <p className="max-w-[85%] self-end rounded-[18px] rounded-br-[6px] bg-[#1E3F8A] px-4 py-2.5 text-[15px] leading-relaxed text-white">
                    My mug arrived broken. I want to talk to a real person.
                  </p>
                  <p className="max-w-[90%] self-start rounded-[18px] rounded-bl-[6px] bg-[#E4EDE7] px-4 py-2.5 text-[15px] leading-relaxed">
                    I&rsquo;m sorry your mug arrived broken. Please email support within 7 days of delivery with your
                    order number and photos of the damage. I&rsquo;ve also asked a teammate to follow up with you.
                  </p>
                </div>
                <p className="mt-4 rounded-xl bg-[#FBEFD9] px-4 py-2.5 text-sm text-[#5B3A0E]">
                  A teammate has been notified and will follow up with you.
                </p>
              </div>
              <figcaption className="mt-3 text-sm text-[#DCE8E0]">A sample exchange. Try your own in the chat.</figcaption>
            </figure>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-6 py-16 lg:py-20">
        <section>
          <h2 className="font-[family-name:var(--font-display)] text-3xl">How each message is handled</h2>
          <ol className="mt-8 space-y-8">
            {STEPS.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[3rem_1fr] gap-4">
                <span className="font-[family-name:var(--font-display)] text-4xl leading-none text-[#1E3F8A]">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{step.title}</h3>
                  <p className="mt-1 leading-relaxed text-[#3B4A42]">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16">
          <h2 className="font-[family-name:var(--font-display)] text-3xl">What testing showed</h2>
          <div className="mt-5 space-y-4 leading-relaxed text-[#3B4A42]">
            <p>
              I wrote 50 test questions: 36 the agent should answer or politely decline, and 14 that need a person. On
              the first run it answered 2 of those 14 anyway, including a question about a specific order number that it
              has no way to look up.
            </p>
            <p>
              After two prompt changes it handed off all 14 and handled all 36 correctly. I tuned the prompt against
these same questions, so that result is a ceiling, not a guarantee. On 20 fresh questions it again never
answered one that needed a person, but it sent one answerable question to a human anyway, which put the
score at 19 of 20. The write-up covers what the tests do and don&rsquo;t show.
            </p>
            <p>
              <a
                href={`${GITHUB_URL}#evaluation`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#1E3F8A] underline underline-offset-4 hover:text-[#183272]"
              >
                Read the full evaluation on GitHub
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#D3DAD4] px-6 py-8 text-center text-sm text-[#4B5A52]">
        Built with Next.js, Supabase with pgvector, and the Gemini API.
      </footer>
    </div>
  );
}
