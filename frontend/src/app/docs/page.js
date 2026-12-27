import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';
import Header from '@/components/layout/Header';

export const metadata = {
  title: 'Workspace guide | CodeCollab',
  description: 'Create a project, invite your team, save and review changes, and learn editor shortcuts.',
};

const sections = [
  {
    id: 'projects', name: 'Create a project',
    steps: [
      'Sign up with an email address and username. If you received an invite, open the full link first and sign in from there.',
      'On the dashboard, choose New project. Add a name, an optional description and a primary language. Select Create, then open the project to enter its Main room.',
      'Use the star beside a project to find it in the Starred filter on this device. Search also matches language, description and owner.',
    ],
  },
  {
    id: 'members', name: 'Invite teammates',
    steps: [
      'As the owner, choose the member count on a project card. Enter at least two characters of a teammate’s username, then choose Add to grant editing access.',
      'In a room you own, choose Invite, then Copy invite link. Anyone who signs in with that link within 24 hours can edit the project. Share it only with people you trust.',
      'To revoke access, choose Remove next to an editor and confirm. This disconnects the editor and invalidates outstanding invite links for the project.',
    ],
  },
  {
    id: 'files', name: 'Work with files',
    steps: [
      'Open Files. Choose New file or New folder at the top or next to a folder. Include a file extension such as .js or .py to set the editor language.',
      'Choose Import text files to add UTF-8 files up to 1 MiB each. Open a Markdown file and choose Preview to see its formatting.',
      'Use Settings to change the font size, indentation, line wrapping and minimap. Use Download project ZIP in Files to export a copy that includes the text in your open tabs.',
    ],
  },
  {
    id: 'saving', name: 'Save and restore',
    steps: [
      'Teammates can see edits as you type. Choose Save to write the file to the project. Turn on Auto save in Settings to save after a pause while connected.',
      'If you reload the same tab, the editor can recover unsaved drafts from browser storage. Save before closing the tab. If a teammate saved a competing edit, compare the versions before continuing.',
      'Choose History to inspect saved versions. Make a snapshot before a larger change, compare the differences and restore a previous version if needed.',
    ],
  },
  {
    id: 'review', name: 'Review together',
    steps: [
      'Open Review and add a comment with the line number and a question or suggested change. Use Chat for room-wide discussion.',
      'For a live walkthrough, join voice chat and allow microphone access. Use Whiteboard to sketch a design together.',
      'If the server has Gemini configured, select code and open AI for explanations or test ideas. Review the output before using it. Keep secrets out of prompts and shared files.',
    ],
  },
  {
    id: 'execution', name: 'Run code',
    steps: [
      'Run and Terminal are disabled by default. These tools execute on the server and should only be enabled in a trusted local environment.',
      'If they are available, open a source file and choose Run to see its output. Available runtimes depend on the server. Otherwise, download the project ZIP and run the files with your local tools.',
    ],
  },
];

const shortcuts = [
  ['Find files and commands', 'Ctrl + K or Ctrl + P'],
  ['Search saved code', 'Ctrl + Shift + F'],
  ['Toggle Files', 'Ctrl + B'],
  ['Save the current file', 'Ctrl + S'],
  ['Save all files', 'Ctrl + Shift + S'],
  ['Close quick open', 'Esc'],
];

export default function DocsPage() {
  return (
    <>
      <Header publicPage showGuide={false} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-6 sm:py-16">
        <div className="mb-10 border-b border-brand-border pb-8">
          <p className="mb-4 flex items-center gap-2 font-mono text-xs tracking-wider text-brand-accent uppercase">
            <BookOpen size={16} /> CodeCollab
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Workspace guide</h1>
          <p className="mt-4 text-brand-text2">Start a room, bring in a teammate and save your first changes.</p>
        </div>
        <div className="grid items-start gap-10 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-16">
          <nav aria-label="Guide sections" className="grid gap-1 text-sm md:sticky md:top-24">
            {sections.map(({ id, name }) => (
              <a key={id} href={`#${id}`} className="py-1.5 hover:underline" style={{ color: 'var(--text-2)' }}>{name}</a>
            ))}
            <a href="#shortcuts" className="py-1.5 hover:underline" style={{ color: 'var(--text-2)' }}>Keyboard shortcuts</a>
            <Link href="/dashboard" className="mt-3 flex items-center gap-2 py-2 font-semibold">Open dashboard <ArrowRight size={16} /></Link>
          </nav>
          <div className="max-w-2xl space-y-12">
            {sections.map(({ id, name, steps }) => (
              <section key={id} id={id} className="scroll-mt-24">
                <h2 className="mb-4 text-2xl font-semibold tracking-tight">{name}</h2>
                <ol className="ml-5 list-decimal space-y-3 leading-relaxed text-brand-text2 marker:text-brand-accent">
                  {steps.map(step => <li key={step} className="pl-2">{step}</li>)}
                </ol>
              </section>
            ))}
            <section id="shortcuts" className="scroll-mt-24">
              <h2 className="mb-4 text-2xl font-semibold tracking-tight">Keyboard shortcuts</h2>
              <p className="mb-4 text-brand-text2">On a Mac, use Command in place of Ctrl.</p>
              <dl className="divide-y divide-brand-border border-y border-brand-border text-sm">
                {shortcuts.map(([action, keys]) => (
                  <div key={action} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <dt>{action}</dt>
                    <dd><kbd className="border border-brand-borderActive bg-brand-surface1 px-2 py-1 font-mono text-xs">{keys}</kbd></dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
