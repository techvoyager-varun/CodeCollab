import { languageName } from './languages';

export default function ProjectCard({ project, owner, starred, onStar, onOpen, onEdit, onMembers, opening }) {
  const files = Number(project.file_count ?? 0);
  const members = Number(project.member_count ?? 1);
  return (
    <article className="flex min-w-0 flex-col border border-brand-border bg-brand-surface1 transition-colors hover:border-brand-borderActive">
      <div className="flex items-center justify-between gap-2 px-5 pt-4">
        <span className="truncate font-mono text-xs text-brand-accent">
          {languageName(project.language)}
        </span>
        <button onClick={onStar} aria-pressed={starred} aria-label={`Star ${project.name}`}
          title={starred ? 'Remove star' : 'Star project'}
          className={`-mr-2 grid size-9 shrink-0 place-items-center hover:bg-brand-surface2 ${starred ? 'text-brand-accent' : 'text-brand-text2'}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor"
            strokeWidth="1.7" strokeLinejoin="round" fill={starred ? 'currentColor' : 'none'}>
            <path d="m12 2 3.1 6.5 7.1 1-5.1 5 1.2 7.1L12 18.3l-6.3 3.3 1.2-7.1-5.1-5 7.1-1z" />
          </svg>
        </button>
      </div>
      <button className="group mx-5 mb-4 flex flex-1 flex-col items-start gap-2 text-left"
        disabled={!!opening} aria-label={`Open ${project.name}`} onClick={onOpen}>
        <span className="text-lg font-semibold wrap-anywhere transition-colors group-hover:text-brand-accent">
          {project.name} <span aria-hidden="true" className="text-brand-accent">↗</span>
        </span>
        {project.description && (
          <span className="line-clamp-2 text-sm wrap-anywhere text-brand-text2">{project.description}</span>
        )}
        <span className="mt-auto max-w-full truncate pt-3 text-xs text-brand-text2">
          {opening === project.id ? 'Opening…' : owner ? 'Owned by you' : `Shared by ${project.owner_name}`}
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-x-4 border-t border-brand-border px-5 py-1.5 text-xs text-brand-text2">
        <span>{files} {files === 1 ? 'file' : 'files'}</span>
        <button onClick={onMembers} aria-label={`Members of ${project.name}`}
          className="py-3 hover:text-brand-accent hover:underline">
          {members} {members === 1 ? 'member' : 'members'}
        </button>
        {owner && <button onClick={onEdit} aria-label={`Edit ${project.name}`}
          className="ml-auto py-3 hover:text-brand-accent hover:underline">Edit</button>}
      </div>
    </article>
  );
}
