import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Users, Sparkles, Shapes, ShieldCheck, Infinity as InfinityIcon, Download } from "lucide-react";
import { useAuthStore } from "../stores/authStore.js";
import { Logo } from "../components/ui/Brand.jsx";
import Button from "../components/ui/Button.jsx";

const FEATURES = [
  {
    icon: Users,
    title: "Edit together, live",
    text: "See teammates' cursors and changes the moment they happen. Conflicting edits are resolved predictably.",
  },
  {
    icon: Sparkles,
    title: "Diagrams from a sentence",
    text: "Describe a flowchart or architecture and get real shapes and arrows you can move, restyle and extend.",
  },
  {
    icon: Shapes,
    title: "Templates that stay editable",
    text: "Start from flowcharts, mind maps, ER diagrams, kanban boards and more. Every piece is its own object.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    text: "Invite people as editors or viewers with expiring links. Permissions are checked on the server.",
  },
  {
    icon: InfinityIcon,
    title: "Room to think",
    text: "An infinite canvas with pen, shapes, connectors, text and sticky notes, plus undo that respects others.",
  },
  {
    icon: Download,
    title: "Take it with you",
    text: "Export to PNG, SVG or JSON, and import JSON back as editable objects.",
  },
];

// A static illustration of a board in use.
function BoardPreview() {
  return (
    <svg viewBox="0 0 720 400" className="h-auto w-full" role="img" aria-label="A whiteboard with a flowchart, sticky notes and two collaborators' cursors">
      <defs>
        <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="#d4d4d8" />
        </pattern>
        <marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="#1f2937" />
        </marker>
      </defs>
      <rect width="720" height="400" fill="#f7f7f5" />
      <rect width="720" height="400" fill="url(#dots)" />

      <g fontFamily="Inter, system-ui, sans-serif" fontSize="14" fill="#1f2937">
        <rect x="70" y="60" width="150" height="56" rx="6" fill="#fff" stroke="#1f2937" strokeWidth="2" />
        <text x="145" y="93" textAnchor="middle">User signs in</text>

        <path d="M145 116 V156" stroke="#1f2937" strokeWidth="2" markerEnd="url(#head)" />

        <polygon points="145,160 225,205 145,250 65,205" fill="#ffec99" stroke="#1f2937" strokeWidth="2" />
        <text x="145" y="210" textAnchor="middle">Valid?</text>

        <path d="M225 205 H316" stroke="#1f2937" strokeWidth="2" markerEnd="url(#head)" />
        <text x="262" y="196" fontSize="12" fill="#52525b">yes</text>
        <rect x="320" y="178" width="150" height="56" rx="6" fill="#a5d8ff" stroke="#1f2937" strokeWidth="2" />
        <text x="395" y="211" textAnchor="middle">Open dashboard</text>

        <path d="M145 250 V296" stroke="#1f2937" strokeWidth="2" strokeDasharray="6 5" markerEnd="url(#head)" />
        <text x="154" y="278" fontSize="12" fill="#52525b">no</text>
        <ellipse cx="145" cy="330" rx="80" ry="30" fill="#ffc9c9" stroke="#1f2937" strokeWidth="2" />
        <text x="145" y="335" textAnchor="middle">Show error</text>

        <g transform="rotate(-2 580 110)">
          <rect x="510" y="50" width="150" height="120" rx="3" fill="#fef08a" />
          <text x="526" y="80">Add rate limiting</text>
          <text x="526" y="102" fill="#52525b" fontSize="12">to the login route</text>
        </g>
        <g transform="rotate(2 590 280)">
          <rect x="520" y="225" width="150" height="110" rx="3" fill="#bbf7d0" />
          <text x="536" y="255">Remember me?</text>
        </g>
      </g>

      <g>
        <path d="M478 238 l0 18 l5 -5 l4 9 l3 -1 l-4 -9 l7 0 z" fill="#e8590c" stroke="#fff" strokeWidth="1" />
        <rect x="490" y="258" width="44" height="20" rx="4" fill="#e8590c" />
        <text x="512" y="272" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontSize="11" fill="#fff">Priya</text>
      </g>
      <g>
        <path d="M250 120 l0 18 l5 -5 l4 9 l3 -1 l-4 -9 l7 0 z" fill="#3b6cf6" stroke="#fff" strokeWidth="1" />
        <rect x="262" y="140" width="46" height="20" rx="4" fill="#3b6cf6" />
        <text x="285" y="154" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontSize="11" fill="#fff">Daniel</text>
      </g>
    </svg>
  );
}

export default function LandingPage() {
  const status = useAuthStore((s) => s.status);
  const signedIn = status === "authenticated";

  useEffect(() => {
    document.title = "Inkboard · Collaborative whiteboard";
  }, []);

  return (
    <div className="min-h-full bg-white">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          {signedIn ? (
            <Link to="/dashboard">
              <Button>Open dashboard</Button>
            </Link>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost">Log in</Button>
              </Link>
              <Link to="/signup">
                <Button>Sign up</Button>
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-16">
          <div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight text-zinc-900 sm:text-5xl">
              Sketch, plan and diagram together on one canvas.
            </h1>
            <p className="mt-5 max-w-lg text-lg text-zinc-600">
              Inkboard is a shared whiteboard for teams. Draw freely, drop in templates, or describe a diagram and
              get shapes you can actually edit.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={signedIn ? "/dashboard" : "/signup"}>
                <Button size="lg">{signedIn ? "Go to your boards" : "Start for free"}</Button>
              </Link>
              {!signedIn && (
                <Link to="/login">
                  <Button size="lg" variant="secondary">
                    I have an account
                  </Button>
                </Link>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 shadow-sm">
            <BoardPreview />
          </div>
        </section>

        <section className="border-t border-zinc-100 bg-zinc-50/60">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">What you can do</h2>
            <div className="mt-8 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <div key={title}>
                  <Icon className="h-5 w-5 text-accent" aria-hidden />
                  <h3 className="mt-3 text-sm font-semibold text-zinc-900">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 text-xs text-zinc-500 sm:px-6">
        <span>Inkboard</span>
        <span>Built with React, Node.js, Socket.IO and MongoDB</span>
      </footer>
    </div>
  );
}
