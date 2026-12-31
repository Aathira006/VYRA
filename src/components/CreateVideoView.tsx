import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Film,
  Layers,
  Loader2,
  Music,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  ASPECT_RATIOS,
  BUILTIN_THEMES,
  BUILTIN_VOICES,
  EMOTION_OPTIONS,
  estimateSceneCount,
  formatDuration,
  SUPPORTED_LANGUAGES,
  VIDEO_ENGINES,
  VISUAL_STYLES,
} from '../shared/catalog';
import {
  apiFetch,
  downloadAuthenticatedMedia,
  pollJobUntilDone,
  uploadFilesToServer,
  type MediaFileMeta,
  type StoryPlanDto,
  type StudioCapabilities,
} from '../lib/api';
import {
  createProjectWithScenes,
  recordGeneratedVideo,
  updateProjectFields,
  updateSceneFields,
  type CharacterRecord,
  type ProjectRecord,
  type SceneRecord,
} from '../lib/firestoreStore';
import { AuthAudio, AuthImage, AuthVideo } from './AuthMedia';

interface CreateVideoViewProps {
  uid: string;
  characters: CharacterRecord[];
  capabilities: StudioCapabilities | null;
  defaultEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  defaultLanguage: string;
  activeProject: ProjectRecord | null;
  activeScenes: SceneRecord[];
  onProjectLoaded: (project: ProjectRecord, scenes: SceneRecord[]) => void;
  onRefreshLibrary: () => Promise<void>;
  onResetWorkspace: () => void;
}

export const CreateVideoView: React.FC<CreateVideoViewProps> = ({
  uid,
  characters,
  capabilities,
  defaultEngine,
  defaultLanguage,
  activeProject,
  activeScenes,
  onProjectLoaded,
  onRefreshLibrary,
  onResetWorkspace,
}) => {
  // Composer state
  const [prompt, setPrompt] = useState('');
  const [theme, setTheme] = useState<string>(BUILTIN_THEMES[0]);
  const [customTheme, setCustomTheme] = useState('');
  const [visualStyle, setVisualStyle] = useState<string>(VISUAL_STYLES[0]);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [targetDurationSec, setTargetDurationSec] = useState<number>(60);
  const [language, setLanguage] = useState<string>(defaultLanguage || 'en-US');
  const [videoEngine, setVideoEngine] = useState<'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash'>(
    defaultEngine || 'ffmpeg-cinema-reel'
  );
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);
  const [uploads, setUploads] = useState<MediaFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);

  // Active production state
  const [project, setProject] = useState<ProjectRecord | null>(activeProject);
  const [scenes, setScenes] = useState<SceneRecord[]>(activeScenes);
  const [planning, setPlanning] = useState(false);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [stitching, setStitching] = useState(false);
  const [finalMediaId, setFinalMediaId] = useState<string | null>(
    activeProject?.finalMediaId || null
  );
  const [bgMusicMediaId, setBgMusicMediaId] = useState<string | null>(
    activeProject?.bgMusicMediaId || null
  );
  const [busySceneIds, setBusySceneIds] = useState<Record<string, 'audio' | 'video' | 'upload'>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [downloadingFinal, setDownloadingFinal] = useState(false);

  useEffect(() => {
    setProject(activeProject);
    setScenes(activeScenes);
    setFinalMediaId(activeProject?.finalMediaId || null);
    setBgMusicMediaId(activeProject?.bgMusicMediaId || null);
    if (activeProject) {
      setVideoEngine(activeProject.videoEngine);
      setAspectRatio(activeProject.aspectRatio);
      setLanguage(activeProject.language);
    }
  }, [activeProject, activeScenes]);

  const effectiveTheme = theme === 'Custom Theme' ? customTheme.trim() || 'Custom Story' : theme;
  const activeEngineSpec =
    VIDEO_ENGINES.find((e) => e.id === videoEngine) ?? VIDEO_ENGINES[1];
  const estimatedScenes = estimateSceneCount(targetDurationSec, videoEngine);

  const uploadedImages = useMemo(() => uploads.filter((u) => u.kind === 'image'), [uploads]);
  const uploadedAudio = useMemo(() => uploads.filter((u) => u.kind === 'audio'), [uploads]);

  const readySceneCount = useMemo(
    () => scenes.filter((s) => s.status === 'ready' && s.videoMediaId).length,
    [scenes]
  );

  const handleToggleChar = (id: string) => {
    setSelectedCharIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;
    setUploading(true);
    setGlobalError(null);
    try {
      const saved = await uploadFilesToServer(fileList);
      setUploads((prev) => [...prev, ...saved]);
      const firstAudio = saved.find((f) => f.kind === 'audio');
      if (firstAudio && !bgMusicMediaId) setBgMusicMediaId(firstAudio.id);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handlePlanStory = async () => {
    if (!prompt.trim() && uploads.length === 0) {
      setGlobalError('Enter a story idea or upload a script, PDF, or reference image first.');
      return;
    }

    setPlanning(true);
    setGlobalError(null);
    try {
      const chosenChars = characters
        .filter((c) => selectedCharIds.includes(c.id))
        .map((c) => ({
          id: c.id,
          name: c.name,
          role: c.role,
          appearance: c.appearance,
          personality: c.personality,
          defaultVoiceId: c.defaultVoiceId,
        }));

      const { plan } = await apiFetch<{ plan: StoryPlanDto }>('/api/ai/plan-story', {
        method: 'POST',
        body: JSON.stringify({
          prompt: prompt.trim(),
          theme: effectiveTheme,
          visualStyle,
          aspectRatio,
          targetDurationSec,
          language,
          videoEngine,
          existingCharacters: chosenChars,
          attachmentMediaIds: uploads.map((u) => u.id),
        }),
      });

      // Cycle uploaded image refs and selected character portraits onto initial scenes
      const refPool = [
        ...uploadedImages.map((u) => u.id),
        ...characters
          .filter((c) => selectedCharIds.includes(c.id) && c.referenceMediaId)
          .map((c) => c.referenceMediaId as string),
      ];

      const { project: savedProject, scenes: savedScenes } = await createProjectWithScenes({
        ownerId: uid,
        title: plan.projectTitle,
        logline: plan.logline,
        storyPrompt: prompt.trim() || `Created from ${uploads.length} uploaded reference(s).`,
        theme: effectiveTheme,
        visualStyle,
        aspectRatio,
        targetDurationSec: plan.totalEstimatedDurationSec || targetDurationSec,
        language,
        videoEngine,
        bgMusicMediaId: bgMusicMediaId || undefined,
        scenes: plan.scenes.map((s, idx) => ({
          order: idx + 1,
          title: s.title,
          description: s.description,
          visualPrompt: s.visualPrompt,
          cameraDirection: s.cameraDirection,
          motionPreset: s.motionPreset,
          narration:
            s.narration ||
            s.dialogueLines.map((d) => `${d.speaker}: ${d.text}`).join(' '),
          voiceId: s.suggestedVoiceId || BUILTIN_VOICES[0].id,
          emotion: s.emotion || 'Natural',
          durationSec: s.durationSec,
          refImageMediaId: refPool.length > 0 ? refPool[idx % refPool.length] : undefined,
        })),
      });

      setProject(savedProject);
      setScenes(savedScenes);
      setFinalMediaId(null);
      onProjectLoaded(savedProject, savedScenes);
      await onRefreshLibrary();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Story planning failed.');
    } finally {
      setPlanning(false);
    }
  };

  const patchLocalScene = (sceneId: string, patch: Partial<SceneRecord>) => {
    setScenes((prev) => prev.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)));
  };

  const handleSaveSceneEdit = async (scene: SceneRecord, patch: Partial<SceneRecord>) => {
    if (!project) return;
    patchLocalScene(scene.id, patch);
    try {
      await updateSceneFields(project.id, scene.id, patch);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to update scene.');
    }
  };

  const handleSceneRefUpload = async (
    scene: SceneRecord,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setBusySceneIds((prev) => ({ ...prev, [scene.id]: 'upload' }));
    setGlobalError(null);
    try {
      const [uploaded] = await uploadFilesToServer([file]);
      if (uploaded) {
        patchLocalScene(scene.id, { refImageMediaId: uploaded.id });
        await updateSceneFields(project.id, scene.id, { refImageMediaId: uploaded.id });
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Scene image upload failed.');
    } finally {
      setBusySceneIds((prev) => {
        const next = { ...prev };
        delete next[scene.id];
        return next;
      });
      e.target.value = '';
    }
  };

  const handleGenerateSceneVoice = async (scene: SceneRecord): Promise<string | null> => {
    if (!project) return null;
    if (!scene.narration.trim()) {
      setGlobalError(`Scene ${scene.order} has no narration or dialogue text.`);
      return null;
    }
    setBusySceneIds((prev) => ({ ...prev, [scene.id]: 'audio' }));
    setGlobalError(null);
    try {
      const res = await apiFetch<{ media: MediaFileMeta; durationSec: number }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: scene.narration.trim(),
          voiceId: scene.voiceId,
          language: project.language,
          emotion: scene.emotion,
          speed: 1.0,
          label: `scene-${scene.order}-voice`,
        }),
      });
      const patch: Partial<SceneRecord> = {
        audioMediaId: res.media.id,
        status: scene.videoMediaId ? 'ready' : 'audio_ready',
        errorMessage: '',
      };
      patchLocalScene(scene.id, patch);
      await updateSceneFields(project.id, scene.id, patch);
      return res.media.id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voice generation failed.';
      patchLocalScene(scene.id, { errorMessage: message });
      await updateSceneFields(project.id, scene.id, { errorMessage: message });
      setGlobalError(message);
      return null;
    } finally {
      setBusySceneIds((prev) => {
        const next = { ...prev };
        delete next[scene.id];
        return next;
      });
    }
  };

  const handleRenderScene = async (
    scene: SceneRecord,
    overrideAudioId?: string | null
  ): Promise<boolean> => {
    if (!project) return false;
    setBusySceneIds((prev) => ({ ...prev, [scene.id]: 'video' }));
    patchLocalScene(scene.id, { status: 'rendering', errorMessage: '' });
    setGlobalError(null);

    try {
      const { job } = await apiFetch<{ job: { id: string } }>('/api/ai/generate-scene', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          sceneTitle: `Scene ${scene.order} — ${scene.title}`,
          engineId: videoEngine,
          visualPrompt: scene.visualPrompt,
          aspectRatio: project.aspectRatio,
          durationSec: scene.durationSec,
          resolution: '720p',
          motionPreset: scene.motionPreset,
          referenceImageMediaIds: scene.refImageMediaId ? [scene.refImageMediaId] : [],
          audioMediaId: overrideAudioId !== undefined ? overrideAudioId : scene.audioMediaId || null,
        }),
      });

      const finished = await pollJobUntilDone(job.id);
      if (finished.status === 'failed' || !finished.result?.media) {
        const errMsg = finished.error || 'Scene rendering failed.';
        patchLocalScene(scene.id, { status: 'failed', errorMessage: errMsg });
        await updateSceneFields(project.id, scene.id, { status: 'failed', errorMessage: errMsg });
        setGlobalError(errMsg);
        return false;
      }

      const videoMedia = finished.result.media;
      const patch: Partial<SceneRecord> = {
        videoMediaId: videoMedia.id,
        status: 'ready',
        errorMessage: '',
        interactionId: finished.result.interactionId || undefined,
      };
      patchLocalScene(scene.id, patch);
      await updateSceneFields(project.id, scene.id, patch);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scene rendering failed.';
      patchLocalScene(scene.id, { status: 'failed', errorMessage: msg });
      await updateSceneFields(project.id, scene.id, { status: 'failed', errorMessage: msg });
      setGlobalError(msg);
      return false;
    } finally {
      setBusySceneIds((prev) => {
        const next = { ...prev };
        delete next[scene.id];
        return next;
      });
    }
  };

  const handleGenerateAllVoices = async () => {
    if (!project || scenes.length === 0) return;
    setGlobalError(null);
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      if (!scene.narration.trim()) continue;
      setBatchStatus(`Generating voice ${i + 1} of ${scenes.length}`);
      const id = await handleGenerateSceneVoice(scene);
      if (!id) break;
    }
    setBatchStatus(null);
  };

  const handleRenderAllScenes = async () => {
    if (!project || scenes.length === 0) return;
    setGlobalError(null);
    await updateProjectFields(project.id, { status: 'rendering', videoEngine });

    let succeeded = 0;
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      setBatchStatus(`Rendering scene ${i + 1} of ${scenes.length}`);
      let audioId = scene.audioMediaId || null;
      if (!audioId && scene.narration.trim()) {
        audioId = await handleGenerateSceneVoice(scene);
      }
      const ok = await handleRenderScene(scene, audioId);
      if (!ok) {
        await updateProjectFields(project.id, { status: 'failed' });
        setBatchStatus(null);
        return;
      }
      succeeded++;
    }
    if (succeeded > 0) {
      await updateProjectFields(project.id, { status: 'planned' });
    }
    setBatchStatus(null);
  };

  const handleStitchFinalVideo = async () => {
    if (!project) return;
    const readyIds = scenes
      .filter((s) => s.status === 'ready' && s.videoMediaId)
      .map((s) => s.videoMediaId as string);
    if (readyIds.length === 0) {
      setGlobalError('Render at least one scene before combining into a final video.');
      return;
    }

    setStitching(true);
    setGlobalError(null);
    setBatchStatus(`Combining ${readyIds.length} scenes with FFmpeg`);
    try {
      const { job } = await apiFetch<{ job: { id: string } }>('/api/ai/stitch-project', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          title: project.title,
          aspectRatio: project.aspectRatio,
          resolution: '720p',
          sceneMediaIds: readyIds,
          backgroundMusicMediaId: bgMusicMediaId || null,
          musicVolume: 0.2,
        }),
      });

      const finished = await pollJobUntilDone(job.id);
      if (finished.status === 'failed' || !finished.result?.media) {
        throw new Error(finished.error || 'Video assembly failed.');
      }

      const finalMedia = finished.result.media;
      const finalDur = finished.result.durationSec || project.targetDurationSec;
      setFinalMediaId(finalMedia.id);

      await updateProjectFields(project.id, {
        status: 'completed',
        finalMediaId: finalMedia.id,
      });

      await recordGeneratedVideo({
        ownerId: uid,
        projectId: project.id,
        title: project.title,
        theme: project.theme,
        aspectRatio: project.aspectRatio,
        durationSec: finalDur,
        sceneCount: readyIds.length,
        videoEngine,
        mediaId: finalMedia.id,
      });

      setProject((prev) => (prev ? { ...prev, status: 'completed', finalMediaId: finalMedia.id } : prev));
      await onRefreshLibrary();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to stitch final video.');
    } finally {
      setStitching(false);
      setBatchStatus(null);
    }
  };

  const handleDownloadFinal = async () => {
    if (!finalMediaId || !project) return;
    setDownloadingFinal(true);
    try {
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'vyra-film';
      await downloadAuthenticatedMedia(finalMediaId, `${safeName}.mp4`);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingFinal(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            {project ? project.title : 'Create Video'}
          </h1>
          <p className="text-sm text-[#9B9BB0] mt-1">
            {project
              ? project.logline
              : 'Describe a story, upload references, pick characters and voices, and generate your film scene by scene.'}
          </p>
        </div>
        {project && (
          <button
            onClick={() => {
              setProject(null);
              setScenes([]);
              setFinalMediaId(null);
              setGlobalError(null);
              onResetWorkspace();
            }}
            className="px-3.5 py-2 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            Start new story
          </button>
        )}
      </div>

      {globalError && (
        <div className="flex items-start gap-2.5 text-xs text-[#FCA5A5] bg-[#281318] border border-[#5C2330] rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
          <p className="leading-relaxed">{globalError}</p>
        </div>
      )}

      {/* Composer (when no project loaded yet) */}
      {!project && (
        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Prompt & Uploads */}
          <div className="xl:col-span-8 space-y-6">
            <div className="bg-[#12121A] border border-[#232333] rounded-xl p-5 sm:p-6 space-y-5">
              <label className="block space-y-2">
                <span className="text-sm font-medium text-white">Story prompt or script</span>
                <textarea
                  rows={6}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Write your idea or paste a complete story... e.g. Under an ancient banyan tree in a misty Tamil village, a grandmother tells her grandson the secret of the glowing brass lantern that guides lost travelers home."
                  className="w-full bg-[#0B0B11] border border-[#29293B] rounded-xl p-4 text-sm text-white placeholder-[#595970] leading-relaxed focus:outline-none focus:border-[#7C3AED] resize-y"
                />
              </label>

              {/* Upload reference materials */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D4D4E2]">
                    Reference materials (images, character photos, scripts, PDFs, audio, video)
                  </span>
                  <label className="px-3 py-1.5 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer flex items-center gap-1.5">
                    {uploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#A78BFA]" />
                    )}
                    <span>{uploading ? 'Uploading' : 'Upload files'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,audio/*,video/*,.pdf,.txt,.md"
                      className="hidden"
                      onChange={handleUploadFiles}
                    />
                  </label>
                </div>

                {uploads.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {uploads.map((file) => (
                      <div
                        key={file.id}
                        className="bg-[#0C0C12] border border-[#262636] rounded-lg p-2 flex flex-col gap-2"
                      >
                        <div className="aspect-video rounded overflow-hidden bg-[#161622] flex items-center justify-center">
                          {file.kind === 'image' ? (
                            <AuthImage mediaId={file.id} alt={file.originalName} />
                          ) : file.kind === 'audio' ? (
                            <Music className="w-5 h-5 text-[#A78BFA]" />
                          ) : file.kind === 'video' ? (
                            <Film className="w-5 h-5 text-[#A78BFA]" />
                          ) : (
                            <FileText className="w-5 h-5 text-[#A78BFA]" />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] text-[#D4D4E2] truncate">
                            {file.originalName}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setUploads((prev) => prev.filter((item) => item.id !== file.id))
                            }
                            aria-label={`Remove ${file.originalName}`}
                            className="text-[#6E6E85] hover:text-[#F87171] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reusable Characters Picker */}
              {characters.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-[#1E1E2C]">
                  <span className="text-xs font-medium text-[#D4D4E2]">
                    Reuse characters from your library
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {characters.map((char) => {
                      const active = selectedCharIds.includes(char.id);
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => handleToggleChar(char.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#7C3AED]/20 border-[#7C3AED] text-white'
                              : 'bg-[#0C0C12] border-[#262636] text-[#9B9BB0] hover:text-white'
                          }`}
                        >
                          {char.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Theme & Style */}
            <div className="bg-[#12121A] border border-[#232333] rounded-xl p-5 sm:p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Theme</span>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                    className="w-full h-10 bg-[#0B0B11] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  >
                    {BUILTIN_THEMES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Visual style</span>
                  <select
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value)}
                    className="w-full h-10 bg-[#0B0B11] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  >
                    {VISUAL_STYLES.map((vs) => (
                      <option key={vs} value={vs}>
                        {vs}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {theme === 'Custom Theme' && (
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Your custom theme</span>
                  <input
                    type="text"
                    value={customTheme}
                    onChange={(e) => setCustomTheme(e.target.value)}
                    placeholder="e.g. Retro 1990s coastal mystery, Underwater civilization documentary..."
                    className="w-full h-10 bg-[#0B0B11] border border-[#29293B] rounded-lg px-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Right 4 cols: Format, Duration, Engine, Generate */}
          <aside className="xl:col-span-4 bg-[#12121A] border border-[#232333] rounded-xl p-5 sm:p-6 space-y-5">
            {/* Aspect Ratio */}
            <div className="space-y-2">
              <span className="text-xs text-[#9B9BB0]">Aspect ratio</span>
              <div className="grid grid-cols-3 gap-2">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => setAspectRatio(ar.id)}
                    className={`py-2.5 rounded-lg border text-center transition-colors cursor-pointer ${
                      aspectRatio === ar.id
                        ? 'bg-[#7C3AED]/20 border-[#7C3AED] text-white'
                        : 'bg-[#0B0B11] border-[#262636] text-[#9B9BB0] hover:text-white'
                    }`}
                  >
                    <span className="block text-sm font-mono tabular-nums font-medium">
                      {ar.label}
                    </span>
                    <span className="block text-[10px] text-[#7D7D96] mt-0.5">{ar.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Duration 40s to 20 minutes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9B9BB0]">Target duration</span>
                <span className="font-mono tabular-nums text-white font-medium">
                  {formatDuration(targetDurationSec)}
                </span>
              </div>
              <input
                type="range"
                min={40}
                max={1200}
                step={20}
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                className="w-full accent-[#7C3AED]"
              />
              <div className="flex items-center justify-between text-[11px] text-[#6E6E85] font-mono tabular-nums">
                <span>40s</span>
                <span>~{estimatedScenes} scenes</span>
                <span>20m</span>
              </div>
            </div>

            {/* Language */}
            <label className="block space-y-1.5">
              <span className="text-xs text-[#9B9BB0]">Story & voice language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full h-10 bg-[#0B0B11] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Video Engine Selector */}
            <div className="space-y-2">
              <span className="text-xs text-[#9B9BB0]">Video rendering engine</span>
              <div className="space-y-2">
                {VIDEO_ENGINES.map((engine) => {
                  const selected = videoEngine === engine.id;
                  const readyFlag = capabilities?.engines.find((e) => e.id === engine.id)?.ready;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() => setVideoEngine(engine.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#7C3AED]/15 border-[#7C3AED]'
                          : 'bg-[#0B0B11] border-[#262636] hover:border-[#3A3A52]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{engine.name}</span>
                        <span
                          className={`text-[10px] whitespace-nowrap shrink-0 ${
                            engine.requiresPaidKey ? 'text-[#A78BFA]' : 'text-[#34D399]'
                          }`}
                        >
                          {engine.requiresPaidKey ? 'Paid key' : readyFlag === false ? 'Unavailable' : 'Free ready'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#9B9BB0] mt-1 leading-relaxed">
                        {engine.description}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#7D7D96] leading-relaxed">
                {activeEngineSpec.pricingNote}
              </p>
            </div>

            {uploadedAudio.length > 0 && (
              <label className="block space-y-1.5">
                <span className="text-xs text-[#9B9BB0]">Background music track</span>
                <select
                  value={bgMusicMediaId || ''}
                  onChange={(e) => setBgMusicMediaId(e.target.value || null)}
                  className="w-full h-9 bg-[#0B0B11] border border-[#29293B] rounded-lg px-3 text-xs text-white focus:outline-none focus:border-[#7C3AED]"
                >
                  <option value="">None</option>
                  {uploadedAudio.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.originalName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => void handlePlanStory()}
              disabled={planning}
              className="w-full h-11 bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {planning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Planning scenes</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Plan Story & Scenes</span>
                </>
              )}
            </button>
          </aside>
        </div>
      )}

      {/* Scene-by-Scene Studio (once project is created/loaded) */}
      {project && (
        <div className="space-y-6">
          {/* Production Action Toolbar */}
          <div className="bg-[#12121A] border border-[#232333] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-[#9B9BB0]">
                <span>{project.theme}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">{project.aspectRatio}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">
                  {readySceneCount}/{scenes.length} clips rendered
                </span>
                <span aria-hidden="true"> · </span>
                <span>{project.visualStyle}</span>
              </p>
              {batchStatus && (
                <p className="text-xs text-[#A78BFA] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{batchStatus}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={videoEngine}
                onChange={(e) => {
                  const next = e.target.value as 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
                  setVideoEngine(next);
                  void updateProjectFields(project.id, { videoEngine: next });
                }}
                aria-label="Active video engine"
                className="h-9 bg-[#0B0B11] border border-[#29293B] rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-[#7C3AED]"
              >
                {VIDEO_ENGINES.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.shortLabel}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleGenerateAllVoices()}
                disabled={Boolean(batchStatus) || stitching}
                className="h-9 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>Voice all</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRenderAllScenes()}
                disabled={Boolean(batchStatus) || stitching}
                className="h-9 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Film className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>Render all</span>
              </button>

              <button
                type="button"
                onClick={() => void handleStitchFinalVideo()}
                disabled={stitching || readySceneCount === 0}
                className="h-9 px-4 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {stitching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>Combine into final video</span>
              </button>
            </div>
          </div>

          {/* Final Stitched Video Player */}
          {finalMediaId && (
            <section className="bg-[#12121A] border border-[#7C3AED]/50 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#232333] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                  <span>Final assembled film ready</span>
                </div>
                <button
                  onClick={() => void handleDownloadFinal()}
                  disabled={downloadingFinal}
                  className="px-4 py-1.5 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer flex items-center gap-1.5"
                >
                  {downloadingFinal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download MP4</span>
                </button>
              </div>
              <div className="aspect-video bg-black max-h-[480px] mx-auto">
                <AuthVideo mediaId={finalMediaId} />
              </div>
            </section>
          )}

          {/* Scene-by-scene Cards */}
          <div className="space-y-4">
            {scenes.map((scene) => {
              const busy = busySceneIds[scene.id];
              return (
                <article
                  key={scene.id}
                  className="bg-[#12121A] border border-[#232333] rounded-xl p-5 grid lg:grid-cols-12 gap-5"
                >
                  {/* Preview Column */}
                  <div className="lg:col-span-4 space-y-3">
                    <div className="aspect-video rounded-lg overflow-hidden border border-[#262636] bg-[#0B0B11]">
                      {scene.videoMediaId ? (
                        <AuthVideo mediaId={scene.videoMediaId} />
                      ) : scene.refImageMediaId ? (
                        <AuthImage
                          mediaId={scene.refImageMediaId}
                          alt={`Scene ${scene.order} reference`}
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#6E6E85] gap-1.5 p-3">
                          <Film className="w-5 h-5" />
                          <span className="text-[11px] text-center">
                            Upload a reference frame or render scene
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex-1 h-8 px-2.5 text-xs font-medium bg-[#1A1A26] hover:bg-[#252536] text-[#D4D4E2] border border-[#2C2C3F] rounded-lg cursor-pointer flex items-center justify-center gap-1.5">
                        {busy === 'upload' ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3 text-[#A78BFA]" />
                        )}
                        <span>Frame image</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => void handleSceneRefUpload(scene, e)}
                        />
                      </label>

                      <select
                        value={scene.motionPreset}
                        onChange={(e) =>
                          void handleSaveSceneEdit(scene, {
                            motionPreset: e.target.value as SceneRecord['motionPreset'],
                          })
                        }
                        aria-label={`Camera motion for scene ${scene.order}`}
                        className="h-8 bg-[#0B0B11] border border-[#29293B] rounded-lg px-2 text-xs text-white"
                      >
                        <option value="zoom_in">Slow zoom in</option>
                        <option value="zoom_out">Slow zoom out</option>
                        <option value="pan_right">Pan right</option>
                        <option value="pan_left">Pan left</option>
                      </select>
                    </div>

                    {scene.audioMediaId && <AuthAudio mediaId={scene.audioMediaId} />}
                  </div>

                  {/* Details & Controls Column */}
                  <div className="lg:col-span-8 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono tabular-nums text-xs text-[#A78BFA]">
                          {String(scene.order).padStart(2, '0')}
                        </span>
                        <h3 className="font-display text-base font-medium text-white truncate">
                          {scene.title}
                        </h3>
                      </div>
                      <span
                        className={`text-xs capitalize ${
                          scene.status === 'ready'
                            ? 'text-[#34D399]'
                            : scene.status === 'failed'
                            ? 'text-[#F87171]'
                            : scene.status === 'rendering'
                            ? 'text-[#A78BFA]'
                            : 'text-[#7D7D96]'
                        }`}
                      >
                        {scene.status.replace('_', ' ')}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{scene.durationSec}s</span>
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8B8BA3]">Visual prompt</span>
                        <textarea
                          rows={2}
                          value={scene.visualPrompt}
                          onChange={(e) =>
                            patchLocalScene(scene.id, { visualPrompt: e.target.value })
                          }
                          onBlur={(e) =>
                            void handleSaveSceneEdit(scene, { visualPrompt: e.target.value })
                          }
                          className="w-full bg-[#0B0B11] border border-[#262636] rounded-lg p-2.5 text-xs text-[#E4E4EE] focus:outline-none focus:border-[#7C3AED]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8B8BA3]">Narration & dialogue</span>
                        <textarea
                          rows={2}
                          value={scene.narration}
                          onChange={(e) =>
                            patchLocalScene(scene.id, { narration: e.target.value })
                          }
                          onBlur={(e) =>
                            void handleSaveSceneEdit(scene, { narration: e.target.value })
                          }
                          className="w-full bg-[#0B0B11] border border-[#262636] rounded-lg p-2.5 text-xs text-[#E4E4EE] focus:outline-none focus:border-[#7C3AED]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <select
                        value={scene.voiceId}
                        onChange={(e) =>
                          void handleSaveSceneEdit(scene, { voiceId: e.target.value })
                        }
                        aria-label={`Voice for scene ${scene.order}`}
                        className="h-9 bg-[#0B0B11] border border-[#262636] rounded-lg px-2.5 text-xs text-white"
                      >
                        {BUILTIN_VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={scene.emotion}
                        onChange={(e) =>
                          void handleSaveSceneEdit(scene, { emotion: e.target.value })
                        }
                        aria-label={`Emotion for scene ${scene.order}`}
                        className="h-9 bg-[#0B0B11] border border-[#262636] rounded-lg px-2.5 text-xs text-white"
                      >
                        {EMOTION_OPTIONS.map((em) => (
                          <option key={em} value={em}>
                            {em}
                          </option>
                        ))}
                      </select>

                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        <input
                          type="number"
                          min={3}
                          max={25}
                          value={scene.durationSec}
                          onChange={(e) =>
                            patchLocalScene(scene.id, {
                              durationSec: Math.max(3, Math.min(25, Number(e.target.value) || 6)),
                            })
                          }
                          onBlur={() =>
                            void handleSaveSceneEdit(scene, { durationSec: scene.durationSec })
                          }
                          aria-label={`Duration seconds for scene ${scene.order}`}
                          className="w-full h-9 bg-[#0B0B11] border border-[#262636] rounded-lg px-2.5 text-xs text-white font-mono tabular-nums"
                        />
                        <span className="text-xs text-[#6E6E85] shrink-0">sec</span>
                      </div>
                    </div>

                    {scene.errorMessage && (
                      <p className="text-xs text-[#FCA5A5] bg-[#281318] border border-[#5C2330] rounded-lg px-3 py-2">
                        {scene.errorMessage}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleGenerateSceneVoice(scene)}
                        disabled={Boolean(busy)}
                        className="h-8 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {busy === 'audio' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#A78BFA]" />
                        )}
                        <span>{scene.audioMediaId ? 'Regenerate voice' : 'Generate voice'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRenderScene(scene)}
                        disabled={Boolean(busy)}
                        className="h-8 px-3 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {busy === 'video' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : scene.videoMediaId ? (
                          <RefreshCw className="w-3.5 h-3.5" />
                        ) : (
                          <Film className="w-3.5 h-3.5" />
                        )}
                        <span>{scene.videoMediaId ? 'Regenerate clip' : 'Render scene'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
