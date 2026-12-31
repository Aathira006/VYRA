import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Clapperboard,
  Film,
  FolderOpen,
  Menu,
  Mic2,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { fetchCapabilities, type StudioCapabilities } from './lib/api';
import {
  ensureUserProfile,
  listMyCharacters,
  listMyGeneratedVideos,
  listMyProjects,
  listProjectScenes,
  type CharacterRecord,
  type GeneratedVideoRecord,
  type ProjectRecord,
  type SceneRecord,
  type UserProfileRecord,
} from './lib/firestoreStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInLanding } from './components/SignInLanding';
import { CreateVideoView } from './components/CreateVideoView';
import { ProjectsView } from './components/ProjectsView';
import { CharacterLibraryView } from './components/CharacterLibraryView';
import { VoiceLibraryView } from './components/VoiceLibraryView';
import { GeneratedVideosView } from './components/GeneratedVideosView';
import { SettingsView } from './components/SettingsView';

type StudioTab =
  | 'create'
  | 'projects'
  | 'characters'
  | 'voices'
  | 'videos'
  | 'settings';

const NAV_ITEMS: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'create', label: 'Create Video', icon: Clapperboard },
  { id: 'projects', label: 'My Projects', icon: FolderOpen },
  { id: 'characters', label: 'Character Library', icon: Users },
  { id: 'voices', label: 'Voice Library', icon: Mic2 },
  { id: 'videos', label: 'Generated Videos', icon: Film },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [capabilities, setCapabilities] = useState<StudioCapabilities | null>(null);

  const [tab, setTab] = useState<StudioTab>('create');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [characters, setCharacters] = useState<CharacterRecord[]>([]);
  const [generatedVideos, setGeneratedVideos] = useState<GeneratedVideoRecord[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [activeScenes, setActiveScenes] = useState<SceneRecord[]>([]);

  useEffect(() => {
    void fetchCapabilities()
      .then((cap) => setCapabilities(cap))
      .catch(() => setCapabilities(null));
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setProjects([]);
        setCharacters([]);
        setGeneratedVideos([]);
        setActiveProject(null);
        setActiveScenes([]);
      }
    });
    return unsub;
  }, []);

  const refreshLibrary = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const [prof, projs, chars, vids] = await Promise.all([
      ensureUserProfile(),
      listMyProjects(uid),
      listMyCharacters(uid),
      listMyGeneratedVideos(uid),
    ]);
    setProfile(prof);
    setProjects(projs);
    setCharacters(chars);
    setGeneratedVideos(vids);
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    void refreshLibrary().catch((err) => console.error('Initial studio load failed:', err));
  }, [authReady, user?.uid, refreshLibrary]);

  const handleOpenProject = async (project: ProjectRecord) => {
    try {
      const scenes = await listProjectScenes(project.id);
      setActiveProject(project);
      setActiveScenes(scenes);
      setTab('create');
      setMobileNavOpen(false);
    } catch (err) {
      console.error('Failed to open project:', err);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090D] flex items-center justify-center text-sm text-[#9B9BB0]">
        Loading VYRA AI Studio
      </div>
    );
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <SignInLanding />
      </ErrorBoundary>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === tab) ?? NAV_ITEMS[0];

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#09090D] text-[#E4E4EE] flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-[248px] shrink-0 flex-col border-r border-[#1C1C28] bg-[#0C0C12] sticky top-0 h-screen">
          <div className="h-16 px-6 flex items-center border-b border-[#1C1C28]">
            <button
              onClick={() => setTab('create')}
              className="font-display text-lg font-bold tracking-tight text-white cursor-pointer whitespace-nowrap"
            >
              VYRA AI Studio
            </button>
          </div>
          <nav className="flex-1 p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1D1830] text-white'
                      : 'text-[#9B9BB0] hover:text-white hover:bg-[#14141F]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-[#A78BFA]' : 'text-[#6E6E85]'}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-[#1C1C28]">
            <p className="text-xs font-medium text-[#D4D4E2] truncate">
              {profile?.displayName || user.displayName || 'Creator'}
            </p>
            <p className="text-[11px] text-[#6E6E85] truncate">{user.email}</p>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative w-[260px] bg-[#0C0C12] border-r border-[#1C1C28] flex flex-col h-full">
              <div className="h-16 px-5 flex items-center justify-between border-b border-[#1C1C28]">
                <span className="font-display text-lg font-bold text-white">VYRA AI Studio</span>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="text-[#9B9BB0] hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full h-11 px-3 rounded-lg text-sm font-medium flex items-center gap-3 cursor-pointer ${
                        active
                          ? 'bg-[#1D1830] text-white'
                          : 'text-[#9B9BB0] hover:text-white hover:bg-[#14141F]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-[#A78BFA]' : 'text-[#6E6E85]'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-16 px-5 md:px-8 border-b border-[#1C1C28] bg-[#09090D]/90 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation"
                className="lg:hidden text-[#9B9BB0] hover:text-white cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="text-sm text-[#9B9BB0] truncate">
                Studio <span aria-hidden="true">/</span>{' '}
                <span className="text-white font-medium">{currentNav.label}</span>
              </span>
            </div>
            <button
              onClick={() => {
                setActiveProject(null);
                setActiveScenes([]);
                setTab('create');
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              New film
            </button>
          </header>

          <main className="flex-1 w-full max-w-[1260px] mx-auto px-5 md:px-8 py-8">
            {tab === 'create' && (
              <CreateVideoView
                uid={user.uid}
                characters={characters}
                capabilities={capabilities}
                defaultEngine={profile?.defaultEngine || 'ffmpeg-cinema-reel'}
                defaultLanguage={profile?.defaultLanguage || 'en-US'}
                activeProject={activeProject}
                activeScenes={activeScenes}
                onProjectLoaded={(proj, scns) => {
                  setActiveProject(proj);
                  setActiveScenes(scns);
                }}
                onRefreshLibrary={refreshLibrary}
                onResetWorkspace={() => {
                  setActiveProject(null);
                  setActiveScenes([]);
                }}
              />
            )}

            {tab === 'projects' && (
              <ProjectsView
                projects={projects}
                onOpenProject={(proj) => void handleOpenProject(proj)}
                onNewProject={() => {
                  setActiveProject(null);
                  setActiveScenes([]);
                  setTab('create');
                }}
                onRefresh={refreshLibrary}
              />
            )}

            {tab === 'characters' && (
              <CharacterLibraryView
                uid={user.uid}
                characters={characters}
                onRefresh={refreshLibrary}
              />
            )}

            {tab === 'voices' && (
              <VoiceLibraryView defaultLanguage={profile?.defaultLanguage || 'en-US'} />
            )}

            {tab === 'videos' && (
              <GeneratedVideosView
                videos={generatedVideos}
                projects={projects}
                onOpenProject={(proj) => void handleOpenProject(proj)}
                onGoCreate={() => setTab('create')}
              />
            )}

            {tab === 'settings' && (
              <SettingsView
                profile={profile}
                capabilities={capabilities}
                onProfileUpdated={refreshLibrary}
              />
            )}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}
