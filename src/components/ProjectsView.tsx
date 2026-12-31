import React, { useMemo, useState } from 'react';
import { FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import { formatDuration, VIDEO_ENGINES } from '../shared/catalog';
import { deleteProject, type ProjectRecord } from '../lib/firestoreStore';

export const ProjectsView: React.FC<{
  projects: ProjectRecord[];
  onOpenProject: (project: ProjectRecord) => void;
  onNewProject: () => void;
  onRefresh: () => Promise<void>;
}> = ({ projects, onOpenProject, onNewProject, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.theme.toLowerCase().includes(q) ||
        p.logline.toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await deleteProject(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete project.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            My Projects
          </h1>
          <p className="text-sm text-[#9B9BB0] mt-1">
            Your private filmmaking projects are visible only to your signed-in account.
          </p>
        </div>
        <button
          onClick={onNewProject}
          className="px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New video</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6E6E85] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by title or theme"
            className="w-full h-10 bg-[#12121A] border border-[#242434] rounded-lg pl-9 pr-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#12121A] border border-[#232333] rounded-lg overflow-x-auto">
          {(['all', 'planned', 'rendering', 'completed', 'failed'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === st
                  ? 'bg-[#26263A] text-white'
                  : 'text-[#9B9BB0] hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="text-xs text-[#F87171] bg-[#2B151A] border border-[#5B222C] rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="bg-[#12121A] border border-[#232333] rounded-xl p-10 text-center space-y-3">
          <FolderOpen className="w-7 h-7 text-[#6E6E85] mx-auto" />
          <h3 className="font-display text-lg font-medium text-white">
            {projects.length === 0 ? 'No projects yet' : 'No matching projects'}
          </h3>
          <p className="text-sm text-[#9B9BB0] max-w-md mx-auto">
            {projects.length === 0
              ? 'Head to Create Video to write a story prompt and automatically build your first scene-by-scene project.'
              : 'Try a different search keyword or status filter.'}
          </p>
          {projects.length === 0 && (
            <button
              onClick={onNewProject}
              className="mt-2 px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer"
            >
              Create your first video
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#12121A] border border-[#232333] rounded-xl overflow-hidden divide-y divide-[#1E1E2C]">
          {filtered.map((project) => {
            const engine = VIDEO_ENGINES.find((e) => e.id === project.videoEngine);
            return (
              <div
                key={project.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#171722] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <button
                    onClick={() => onOpenProject(project)}
                    className="font-display text-[17px] font-medium text-white hover:text-[#A78BFA] text-left truncate block w-full cursor-pointer"
                  >
                    {project.title}
                  </button>
                  <p className="text-xs text-[#9B9BB0]">
                    <span>{project.theme}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{project.aspectRatio}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {formatDuration(project.targetDurationSec)}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{project.sceneCount} scenes</span>
                    <span aria-hidden="true"> · </span>
                    <span>{engine?.shortLabel || project.videoEngine}</span>
                  </p>
                  {project.logline && (
                    <p className="text-xs text-[#7D7D96] truncate max-w-2xl">{project.logline}</p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-xs capitalize ${
                      project.status === 'completed'
                        ? 'text-[#34D399]'
                        : project.status === 'failed'
                        ? 'text-[#F87171]'
                        : 'text-[#A78BFA]'
                    }`}
                  >
                    {project.status}
                  </span>
                  <button
                    onClick={() => onOpenProject(project)}
                    className="px-3.5 py-1.5 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    onClick={() => void handleDelete(project.id)}
                    disabled={deletingId === project.id}
                    aria-label={`Delete ${project.title}`}
                    className="h-8 w-8 flex items-center justify-center text-[#8B8BA3] hover:text-[#F87171] border border-[#28283A] rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
