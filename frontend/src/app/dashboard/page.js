'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import Header from '@/components/layout/Header';
import Button from '@/components/ui/Button';
import CreateProjectModal from '@/components/dashboard/CreateProjectModal';
import ProjectCard from '@/components/dashboard/ProjectCard';
import ProjectMembers from '@/components/dashboard/ProjectMembers';
import { languageName } from '@/components/dashboard/languages';

const control = 'min-w-0 border border-brand-border bg-brand-surface1 px-3 py-2 text-base sm:text-sm';
const grid = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  if (!user) return <main role="status" className="m-auto text-sm text-brand-text2">Loading…</main>;
  return <Projects key={user.id} user={user} />;
}

function readStars(key) {
  try {
    const values = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(values)) return values;
  } catch {
    // Keep project access available when browser preferences cannot be read.
  }
  return [];
}

function Projects({ user }) {
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [projects, setProjects] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const starsKey = `codecollab-stars:${user.id}`;
  const [stars, setStars] = useState(() => readStars(starsKey));

  useEffect(() => {
    let active = true;
    api.get('/api/projects')
      .then(data => { if (active) setProjects(data.projects); })
      .catch(err => { if (active) setLoadError(err.message); });
    return () => { active = false; };
  }, [retry]);

  function updateStars(next) {
    setStars(next);
    try {
      localStorage.setItem(starsKey, JSON.stringify(next));
    } catch {
      toast.error('Could not save your stars on this device.');
    }
  }

  function resetFilters() {
    setFilter('all');
    setQuery('');
  }

  function updateProject(id, values) {
    setProjects(current => current.map(item => item.id === id ? { ...item, ...values } : item));
  }

  function saveProject(project) {
    if (dialog.project) {
      updateProject(project.id, project);
      toast.success('Project updated');
    } else {
      setProjects(current => [{ ...project, owner_name: user.username }, ...current]);
      resetFilters();
      setSort('newest');
      toast.success('Project created');
    }
    setDialog(null);
  }

  function deleteProject(id) {
    setProjects(current => current.filter(item => item.id !== id));
    if (stars.includes(id)) updateStars(stars.filter(star => star !== id));
    setDialog(null);
    toast.success('Project deleted');
  }

  async function openProject(project) {
    if (opening) return;
    setOpening(project.id);
    try {
      const { rooms } = await api.get(`/api/rooms/project/${project.id}`);
      let room = rooms.find(item => item.name === 'Main') || rooms[0];
      if (!room) {
        // Projects created before automatic room provisioning may have no rooms.
        const data = await api.post('/api/rooms', { projectId: project.id, name: 'Main' });
        room = data.room;
      }
      router.push(`/room/${encodeURIComponent(room.id)}`);
    } catch (err) {
      toast.error(err.message);
      setOpening(null);
    }
  }

  const term = query.trim().toLowerCase();
  const visible = (projects || []).filter(item => {
    if (filter === 'starred' && !stars.includes(item.id)) return false;
    if (filter === 'owned' && item.owner_id !== user.id) return false;
    if (filter === 'shared' && item.owner_id === user.id) return false;
    return [item.name, item.description, item.owner_name, item.language, languageName(item.language)]
      .some(field => field?.toLowerCase().includes(term));
  });
  if (sort === 'name') visible.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (sort === 'oldest') visible.reverse();

  return (
    <>
      <Header>
        <span className="hidden max-w-48 truncate font-mono text-xs text-brand-text2 sm:block">{user.username}</span>
        <button onClick={logout} className="shrink-0 py-2 hover:text-brand-error">Log out</button>
      </Header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">Projects</h1>
          <Button disabled={!projects} onClick={() => setDialog({ type: 'edit' })}>
            <span aria-hidden="true">+ </span>New project
          </Button>
        </div>

        {loadError ? (
          <div role="alert" className="border border-brand-border p-8 text-center">
            <p className="mb-4">{loadError}</p>
            <Button onClick={() => { setLoadError(''); setRetry(retry + 1); }}>Retry</Button>
          </div>
        ) : !projects ? (
          <div role="status" className={grid}>
            <span className="sr-only">Loading projects…</span>
            {[1, 2, 3].map(i => <div key={i} className="skeleton h-48" />)}
          </div>
        ) : !projects.length ? (
          <div className="border border-dashed border-brand-borderActive px-5 py-16 text-center">
            <h2 className="mb-2 text-lg font-medium">No projects yet</h2>
            <p className="mx-auto mb-6 max-w-sm text-sm text-brand-text2">
              Create a project to start coding, or open an invite link to join a teammate.
            </p>
            <Button onClick={() => setDialog({ type: 'edit' })} variant="secondary">Create your first project →</Button>
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_auto_auto]">
              <input type="search" aria-label="Search projects" value={query}
                onChange={event => setQuery(event.target.value)} placeholder="Search projects, languages or owners"
                className={`${control} col-span-2 sm:col-span-1`} />
              <select aria-label="Filter projects" className={control} value={filter} onChange={e => setFilter(e.target.value)}>
                <option value="all">All projects</option>
                <option value="starred">Starred</option>
                <option value="owned">Owned by me</option>
                <option value="shared">Shared with me</option>
              </select>
              <select aria-label="Sort projects" className={control} value={sort} onChange={e => setSort(e.target.value)}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            <p role="status" className="mb-4 text-xs text-brand-text2">
              {visible.length} of {projects.length} {projects.length === 1 ? 'project' : 'projects'}
            </p>
            {!visible.length ? (
              <div className="py-12 text-center">
                <p className="mb-4">No matching projects</p>
                <Button variant="secondary" onClick={resetFilters}>Clear filters</Button>
              </div>
            ) : (
              <div className={grid}>
                {visible.map(project => {
                  const starred = stars.includes(project.id);
                  return (
                    <ProjectCard key={project.id} project={project} owner={project.owner_id === user.id}
                      starred={starred} opening={opening} onOpen={() => openProject(project)}
                      onStar={() => updateStars(starred ? stars.filter(id => id !== project.id) : [...stars, project.id])}
                      onEdit={() => setDialog({ type: 'edit', project })}
                      onMembers={() => setDialog({ type: 'members', project })} />
                  );
                })}
              </div>
            )}
          </>
        )}

        {dialog?.type === 'edit' && (
          <CreateProjectModal project={dialog.project} onClose={() => setDialog(null)}
            onSave={saveProject} onDelete={deleteProject} />
        )}
        {dialog?.type === 'members' && (
          <ProjectMembers projectId={dialog.project.id} onClose={() => setDialog(null)}
            onChange={members => updateProject(dialog.project.id, { member_count: members.length })} />
        )}
      </main>
    </>
  );
}
