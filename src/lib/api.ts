import { getIdToken } from './firebase';

export interface MediaFileMeta {
  id: string;
  ownerId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'audio' | 'video' | 'document';
  sizeBytes: number;
  createdAt: string;
}

export interface StudioCapabilities {
  ffmpegAvailable: boolean;
  geminiKeyConfigured: boolean;
  engines: Array<{
    id: 'gemini-omni-1.2-flash' | 'ffmpeg-cinema-reel';
    name: string;
    shortLabel: string;
    description: string;
    requiresPaidKey: boolean;
    pricingNote: string;
    ready: boolean;
    supportsTextToVideo: boolean;
    supportsImageToVideo: boolean;
    supportsExtension: boolean;
    maxSceneSec: number;
    defaultSceneSec: number;
    availableResolutions: Array<'360p' | '720p' | '1080p'>;
  }>;
  services: Record<
    string,
    {
      name: string;
      model?: string;
      engine?: string;
      configured: boolean;
      requiresPaidKey?: boolean;
      tier: string;
    }
  >;
}

export interface StudioJobDto {
  id: string;
  ownerId: string;
  projectId: string;
  kind: 'scene_render' | 'voice_synth' | 'project_stitch';
  label: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  completedSteps: number;
  totalSteps: number;
  result?: {
    media?: MediaFileMeta;
    durationSec?: number;
    engineUsed?: string;
    interactionId?: string | null;
    sceneCount?: number;
  };
  error?: string;
  errorCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DialogueLineInput {
  speaker: string;
  voiceId: string;
  emotion: string;
  text: string;
}

export interface StoryPlanDto {
  projectTitle: string;
  logline: string;
  detectedLanguage: string;
  totalEstimatedDurationSec: number;
  characters: Array<{
    tempId: string;
    existingCharacterId?: string | null;
    name: string;
    role: string;
    appearance: string;
    personality: string;
    voiceId: string;
  }>;
  scenes: Array<{
    order: number;
    title: string;
    description: string;
    visualPrompt: string;
    cameraDirection: string;
    motionPreset: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
    narration: string;
    dialogueLines: DialogueLineInput[];
    characterNames: string[];
    durationSec: number;
    suggestedVoiceId: string;
    emotion: string;
  }>;
}

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export async function fetchCapabilities(): Promise<StudioCapabilities> {
  const res = await fetch('/api/capabilities');
  if (!res.ok) throw new Error('Unable to fetch studio capabilities.');
  return (await res.json()) as StudioCapabilities;
}

export async function uploadFilesToServer(files: File[]): Promise<MediaFileMeta[]> {
  const formData = new FormData();
  for (const f of files) {
    formData.append('files', f);
  }
  const data = await apiFetch<{ files: MediaFileMeta[] }>('/api/upload', {
    method: 'POST',
    body: formData,
  });
  return data.files;
}

export async function fetchAuthenticatedMediaBlobUrl(mediaId: string): Promise<string> {
  const token = await getIdToken();
  const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to load media (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadAuthenticatedMedia(mediaId: string, filename: string): Promise<void> {
  const blobUrl = await fetchAuthenticatedMediaBlobUrl(mediaId);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
}

export async function pollJobUntilDone(
  jobId: string,
  onUpdate?: (job: StudioJobDto) => void
): Promise<StudioJobDto> {
  const maxAttempts = 180; // up to ~6 minutes
  for (let i = 0; i < maxAttempts; i++) {
    const { job } = await apiFetch<{ job: StudioJobDto }>(`/api/jobs/${encodeURIComponent(jobId)}`);
    onUpdate?.(job);
    if (job.status === 'completed' || job.status === 'failed') {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Job timed out while waiting for server processing.');
}
