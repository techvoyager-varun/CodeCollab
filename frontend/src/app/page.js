'use client';
import Link from 'next/link';
import { ArrowRight, BookOpen, ChevronDown, FileArchive, History, MessagesSquare, MousePointer2, Radio, Sparkles, SquarePen } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/layout/Header';
import EditorPreview from '@/components/layout/EditorPreview';

const features = [
  [MousePointer2, 'Shared editor', 'Follow each other’s cursors, jump between files and work on the same code in Monaco.'],
  [MessagesSquare, 'Chat and voice', 'Ask a question in chat or talk through a tricky change on a voice call.'],
  [SquarePen, 'Whiteboard', 'Draw a flowchart together or sketch a layout before writing the first line.'],
  [History, 'File history', 'Compare saved versions, take a snapshot and restore an earlier draft.'],
  [FileArchive, 'Import and export', 'Bring in text files, preview Markdown and download a project as a ZIP.'],
  [Sparkles, 'Optional AI assistance', 'Select a function and ask Gemini for an explanation, a refactor or test ideas.'],
];

const questions = [
  ['How do I invite a teammate?', 'Open your project and add a registered teammate by username. As the owner, you can also copy a room invite link. Anyone who signs in with it within 24 hours can edit the project.'],
  ['What happens to my changes?', 'Edits appear in the room as you type. Save with Ctrl+S or turn on autosave to store them in the project. If edits conflict, compare the changes before you save again.'],
  ['Can we work without AI?', 'Yes. The editor, review comments, history and collaboration tools work without an AI key. Gemini features need a configured server.'],
  ['Can I run my code?', 'The runner and shell are off by default. They run on the server and are intended only for trusted local setups. You can also download your project and run it with your own tools.'],
];

export default function Home() {
  const { user } = useAuth();
  return (
    <>
      <Header publicPage />
      <main className="flex-1">
        <section className="relative isolate overflow-hidden border-b border-brand-border">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10"
            style={{
              backgroundImage: 'radial-gradient(var(--border-active) 1px, transparent 1px)',
              backgroundSize: '19px 19px',
              maskImage: 'radial-gradient(ellipse 53% 88% at 76% 55%, black 26%, transparent 100%)',
            }} />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.08fr] lg:gap-16 lg:py-24">
            <div>
              <p className="mb-6 flex items-center gap-2.5 font-mono text-xs tracking-wider text-brand-accent uppercase">
                <Radio size={17} /> Real-time pair programming
              </p>
              <h1 className="text-[clamp(3rem,7.1vw,5.2rem)] leading-[1.01] font-bold tracking-[-0.06em]">
                Write code<br /><span className="text-brand-accent">together.</span>
              </h1>
              <p className="mt-6 max-w-md text-base leading-relaxed text-brand-text2 sm:text-lg">
                Share an editor, talk through a bug and review the fix in one browser workspace.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-5">
                <Link href={user ? '/dashboard' : '/register'} style={{ color: 'var(--base)' }}
                  className="inline-flex items-center gap-3 bg-brand-accent px-5 py-3 text-sm font-bold transition-colors hover:bg-brand-accentHover">
                  {user ? 'Open dashboard' : 'Start coding'} <ArrowRight size={17} />
                </Link>
                <Link href="/docs" className="inline-flex items-center gap-2 py-3 text-sm font-medium hover:underline"
                  style={{ color: 'var(--text-1)' }}><BookOpen size={16} /> Read the guide</Link>
              </div>
            </div>
            <EditorPreview />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-14 sm:px-6 sm:py-20">
          <h2 className="mb-9 text-3xl font-semibold tracking-tight sm:text-4xl">Inside a coding room</h2>
          <div className="grid gap-x-9 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(([Icon, name, text]) => (
              <article key={name} className="border-t border-brand-border pt-6">
                <h3 className="mb-3 flex items-center gap-3 text-lg font-semibold">
                  <Icon size={20} strokeWidth={1.7} className="text-brand-accent" />
                  {name}
                </h3>
                <p className="text-sm leading-relaxed text-brand-text2">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-brand-border bg-brand-surface1">
          <div className="mx-auto grid max-w-6xl gap-7 px-5 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_2fr]">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Common questions</h2>
            <div className="divide-y divide-brand-border">
              {questions.map(([question, answer]) => (
                <details key={question} className="group">
                  <summary className="flex list-none items-center justify-between gap-4 py-4 font-medium">
                    {question}
                    <ChevronDown size={18} className="shrink-0 text-brand-accent transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="max-w-prose pb-5 text-sm leading-relaxed text-brand-text2">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
