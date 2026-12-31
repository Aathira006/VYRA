import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface UserProfileRecord {
  ownerId: string;
  displayName: string;
  email: string;
  defaultEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  defaultLanguage: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  logline: string;
  storyPrompt: string;
  theme: string;
  visualStyle: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  targetDurationSec: number;
  language: string;
  videoEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  status: 'draft' | 'planned' | 'rendering' | 'completed' | 'failed';
  sceneCount: number;
  finalMediaId?: string;
  bgMusicMediaId?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface SceneRecord {
  id: string;
  ownerId: string;
  projectId: string;
  order: number;
  title: string;
  description: string;
  visualPrompt: string;
  cameraDirection: string;
  motionPreset: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
  narration: string;
  voiceId: string;
  emotion: string;
  durationSec: number;
  status: 'pending' | 'audio_ready' | 'rendering' | 'ready' | 'failed';
  refImageMediaId?: string;
  audioMediaId?: string;
  videoMediaId?: string;
  interactionId?: string;
  errorMessage?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface CharacterRecord {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  appearance: string;
  personality: string;
  defaultVoiceId: string;
  language: string;
  referenceMediaId?: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface GeneratedVideoRecord {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  theme: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSec: number;
  sceneCount: number;
  videoEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  mediaId: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function ensureUserProfile(): Promise<UserProfileRecord | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfileRecord;
    }
    const payload = {
      ownerId: user.uid,
      displayName: (user.displayName || 'Creator').slice(0, 120),
      email: (user.email || '').slice(0, 200),
      defaultEngine: 'ffmpeg-cinema-reel' as const,
      defaultLanguage: 'en-US',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(patch: {
  defaultEngine?: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  defaultLanguage?: string;
  displayName?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/private/profile`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Projects
export async function listMyProjects(uid: string): Promise<ProjectRecord[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createProjectWithScenes(params: {
  ownerId: string;
  title: string;
  logline: string;
  storyPrompt: string;
  theme: string;
  visualStyle: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  targetDurationSec: number;
  language: string;
  videoEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  bgMusicMediaId?: string;
  scenes: Array<{
    order: number;
    title: string;
    description: string;
    visualPrompt: string;
    cameraDirection: string;
    motionPreset: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
    narration: string;
    voiceId: string;
    emotion: string;
    durationSec: number;
    refImageMediaId?: string;
  }>;
}): Promise<{ project: ProjectRecord; scenes: SceneRecord[] }> {
  const projectId = makeDocId('proj');
  const projectRef = doc(db, 'projects', projectId);

  const projectData: Record<string, unknown> = {
    ownerId: params.ownerId,
    title: params.title.slice(0, 160),
    logline: params.logline.slice(0, 1000),
    storyPrompt: params.storyPrompt.slice(0, 15000),
    theme: params.theme.slice(0, 120),
    visualStyle: params.visualStyle.slice(0, 120),
    aspectRatio: params.aspectRatio,
    targetDurationSec: params.targetDurationSec,
    language: params.language.slice(0, 20),
    videoEngine: params.videoEngine,
    status: 'planned',
    sceneCount: params.scenes.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.bgMusicMediaId) projectData.bgMusicMediaId = params.bgMusicMediaId.slice(0, 128);

  const createdScenes: SceneRecord[] = [];
  try {
    await setDoc(projectRef, projectData);

    // Commit scenes in batches (max 400 per batch)
    const batchSize = 400;
    for (let i = 0; i < params.scenes.length; i += batchSize) {
      const slice = params.scenes.slice(i, i + batchSize);
      const batch = writeBatch(db);
      for (const s of slice) {
        const sceneId = makeDocId('scn');
        const sceneRef = doc(db, 'projects', projectId, 'scenes', sceneId);
        const sPayload: Record<string, unknown> = {
          ownerId: params.ownerId,
          projectId,
          order: s.order,
          title: s.title.slice(0, 160),
          description: s.description.slice(0, 2000),
          visualPrompt: s.visualPrompt.slice(0, 4000),
          cameraDirection: s.cameraDirection.slice(0, 500),
          motionPreset: s.motionPreset,
          narration: s.narration.slice(0, 3000),
          voiceId: s.voiceId.slice(0, 80),
          emotion: s.emotion.slice(0, 80),
          durationSec: Math.max(3, Math.min(30, Math.round(s.durationSec))),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (s.refImageMediaId) sPayload.refImageMediaId = s.refImageMediaId.slice(0, 128);
        batch.set(sceneRef, sPayload);
        createdScenes.push({
          id: sceneId,
          ...(sPayload as unknown as Omit<SceneRecord, 'id'>),
        });
      }
      await batch.commit();
    }

    return {
      project: {
        id: projectId,
        ...(projectData as unknown as Omit<ProjectRecord, 'id'>),
      },
      scenes: createdScenes,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}`);
  }
}

export async function updateProjectFields(
  projectId: string,
  patch: Partial<Pick<ProjectRecord, 'title' | 'status' | 'finalMediaId' | 'bgMusicMediaId' | 'videoEngine'>>
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const scenesSnap = await getDocs(
      query(collection(db, 'projects', projectId, 'scenes'), limit(200))
    );
    const batch = writeBatch(db);
    scenesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'projects', projectId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listProjectScenes(projectId: string): Promise<SceneRecord[]> {
  const path = `projects/${projectId}/scenes`;
  try {
    const q = query(collection(db, 'projects', projectId, 'scenes'), orderBy('order', 'asc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SceneRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateSceneFields(
  projectId: string,
  sceneId: string,
  patch: Partial<
    Pick<
      SceneRecord,
      | 'title'
      | 'description'
      | 'visualPrompt'
      | 'narration'
      | 'voiceId'
      | 'emotion'
      | 'durationSec'
      | 'motionPreset'
      | 'status'
      | 'refImageMediaId'
      | 'audioMediaId'
      | 'videoMediaId'
      | 'interactionId'
      | 'errorMessage'
    >
  >
): Promise<void> {
  const path = `projects/${projectId}/scenes/${sceneId}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) cleanPatch[k] = v;
  }
  try {
    await updateDoc(doc(db, 'projects', projectId, 'scenes', sceneId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Characters
export async function listMyCharacters(uid: string): Promise<CharacterRecord[]> {
  const path = 'characters';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterRecord, 'id'>) }));
    return items.sort((a, b) => {
      const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCharacter(params: {
  id?: string;
  ownerId: string;
  name: string;
  role: string;
  appearance: string;
  personality: string;
  defaultVoiceId: string;
  language: string;
  referenceMediaId?: string;
}): Promise<CharacterRecord> {
  const id = params.id || makeDocId('char');
  const path = `characters/${id}`;
  const ref = doc(db, 'characters', id);
  const payload: Record<string, unknown> = {
    ownerId: params.ownerId,
    name: params.name.slice(0, 120),
    role: params.role.slice(0, 120),
    appearance: params.appearance.slice(0, 1500),
    personality: params.personality.slice(0, 1000),
    defaultVoiceId: params.defaultVoiceId.slice(0, 80),
    language: params.language.slice(0, 20),
    updatedAt: serverTimestamp(),
  };
  if (params.referenceMediaId) payload.referenceMediaId = params.referenceMediaId.slice(0, 128);

  try {
    if (params.id) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return {
      id,
      ...(payload as unknown as Omit<CharacterRecord, 'id'>),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCharacter(characterId: string): Promise<void> {
  const path = `characters/${characterId}`;
  try {
    await deleteDoc(doc(db, 'characters', characterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Generated Videos
export async function listMyGeneratedVideos(uid: string): Promise<GeneratedVideoRecord[]> {
  const path = 'generatedVideos';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GeneratedVideoRecord, 'id'>),
    }));
    return items.sort((a, b) => {
      const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordGeneratedVideo(params: {
  ownerId: string;
  projectId: string;
  title: string;
  theme: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSec: number;
  sceneCount: number;
  videoEngine: 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash';
  mediaId: string;
}): Promise<GeneratedVideoRecord> {
  const id = makeDocId('vid');
  const path = `generatedVideos/${id}`;
  const payload = {
    ownerId: params.ownerId,
    projectId: params.projectId,
    title: params.title.slice(0, 160),
    theme: params.theme.slice(0, 120),
    aspectRatio: params.aspectRatio,
    durationSec: params.durationSec,
    sceneCount: params.sceneCount,
    videoEngine: params.videoEngine,
    mediaId: params.mediaId.slice(0, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'generatedVideos', id), payload);
    return {
      id,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
