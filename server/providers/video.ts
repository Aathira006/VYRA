import fs from 'fs';
import { mediaBetaAi } from './gemini.ts';
import { renderCinemaReelScene, runBinary, probeDurationSec } from './ffmpegUtils.ts';
import {
  createTempWorkPath,
  getUserMediaPath,
  saveUserMedia,
  type StoredMediaMeta,
} from '../storage.ts';

export interface GenerateSceneVideoInput {
  uid: string;
  engineId: 'gemini-omni-1.2-flash' | 'ffmpeg-cinema-reel';
  visualPrompt: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSec: number;
  resolution?: '360p' | '720p' | '1080p';
  motionPreset?: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
  referenceImageMediaIds?: string[];
  audioMediaId?: string | null;
  previousInteractionId?: string | null;
  sceneTitle?: string;
}

export interface GenerateSceneVideoResult {
  media: StoredMediaMeta;
  durationSec: number;
  engineUsed: 'gemini-omni-1.2-flash' | 'ffmpeg-cinema-reel';
  interactionId?: string;
}

/**
 * Modular video generation dispatcher.
 * - `gemini-omni-1.2-flash`: real generative AI video via Gemini Interactions API (v1beta).
 * - `ffmpeg-cinema-reel`: real downloadable H.264 MP4 rendered via server FFmpeg with
 *   Ken Burns motion from user/character reference images + real Gemini TTS narration audio.
 */
export async function generateSceneVideo(
  input: GenerateSceneVideoInput
): Promise<GenerateSceneVideoResult> {
  if (input.engineId === 'gemini-omni-1.2-flash') {
    return generateWithOmniFlash(input);
  }
  return generateWithCinemaReel(input);
}

async function generateWithOmniFlash(
  input: GenerateSceneVideoInput
): Promise<GenerateSceneVideoResult> {
  const aspectRatio: '16:9' | '9:16' = input.aspectRatio === '9:16' ? '9:16' : '16:9';
  const clampedDur = Math.max(3, Math.min(15, Math.round(input.durationSec)));
  const durationLabel = `${clampedDur}s`;
  const resolution = input.resolution || '720p';

  const contentBlocks: Array<Record<string, unknown>> = [];
  const refIds = (input.referenceImageMediaIds || []).slice(0, 6);
  for (const mediaId of refIds) {
    const found = getUserMediaPath(input.uid, mediaId);
    if (!found) continue;
    if (found.meta.kind === 'image' && ['image/png', 'image/jpeg', 'image/webp'].includes(found.meta.mimeType)) {
      contentBlocks.push({
        type: 'image',
        mime_type: found.meta.mimeType,
        data: fs.readFileSync(found.filePath).toString('base64'),
      });
    }
  }

  contentBlocks.push({
    type: 'text',
    text: input.visualPrompt,
  });

  const payload: Record<string, unknown> = {
    model: 'gemini-omni-1.2-flash',
    input: contentBlocks.length === 1 ? input.visualPrompt : contentBlocks,
    background: false,
    store: true,
    stream: false,
    response_format: {
      type: 'video',
      aspect_ratio: aspectRatio,
      duration: durationLabel,
      resolution,
    },
  };

  if (input.previousInteractionId) {
    payload.previous_interaction_id = input.previousInteractionId;
  }

  const interaction = (await mediaBetaAi.interactions.create(
    payload as unknown as Parameters<typeof mediaBetaAi.interactions.create>[0],
    { timeout: 300_000 }
  )) as {
    id?: string;
    status?: string;
    output_video?: { data?: string; uri?: string; mime_type?: string };
  };

  const videoPart = interaction.output_video;
  let videoBuffer: Buffer;
  if (videoPart?.data) {
    videoBuffer = Buffer.from(videoPart.data, 'base64');
  } else if (videoPart?.uri) {
    const parsedUri = new URL(videoPart.uri);
    if (
      parsedUri.protocol !== 'https:' ||
      parsedUri.hostname !== 'generativelanguage.googleapis.com'
    ) {
      throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
    }
    const upstream = await fetch(parsedUri, {
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY || '' },
    });
    if (!upstream.ok) {
      throw new Error(`Video download failed: HTTP ${upstream.status}`);
    }
    videoBuffer = Buffer.from(await upstream.arrayBuffer());
  } else {
    throw new Error(
      `No video output returned from Gemini Omni Flash (status: ${interaction.status ?? 'unknown'})`
    );
  }

  let finalBuffer = videoBuffer;
  let durationSec = clampedDur;

  // If the scene has synthesized TTS audio, mux it cleanly onto the generated video clip
  if (input.audioMediaId) {
    const audioInfo = getUserMediaPath(input.uid, input.audioMediaId);
    if (audioInfo) {
      const tmpVid = createTempWorkPath(input.uid, '.mp4');
      const tmpOut = createTempWorkPath(input.uid, '.mp4');
      try {
        fs.writeFileSync(tmpVid, videoBuffer);
        await runBinary('ffmpeg', [
          '-y',
          '-i',
          tmpVid,
          '-i',
          audioInfo.filePath,
          '-filter_complex',
          '[1:a]aresample=44100,aformat=channel_layouts=stereo[a]',
          '-map',
          '0:v:0',
          '-map',
          '[a]',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          '-movflags',
          '+faststart',
          tmpOut,
        ]);
        finalBuffer = fs.readFileSync(tmpOut);
        durationSec = (await probeDurationSec(tmpOut)) || clampedDur;
      } finally {
        if (fs.existsSync(tmpVid)) fs.unlinkSync(tmpVid);
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      }
    }
  }

  const media = saveUserMedia(input.uid, finalBuffer, {
    mimeType: videoPart?.mime_type || 'video/mp4',
    originalName: `${input.sceneTitle || 'omni-scene'}.mp4`,
    kind: 'video',
    ext: '.mp4',
  });

  return {
    media,
    durationSec,
    engineUsed: 'gemini-omni-1.2-flash',
    interactionId: interaction.id,
  };
}

async function generateWithCinemaReel(
  input: GenerateSceneVideoInput
): Promise<GenerateSceneVideoResult> {
  let imagePath: string | null = null;
  for (const mediaId of input.referenceImageMediaIds || []) {
    const found = getUserMediaPath(input.uid, mediaId);
    if (found && found.meta.kind === 'image') {
      imagePath = found.filePath;
      break;
    }
  }

  let audioPath: string | null = null;
  if (input.audioMediaId) {
    const audioInfo = getUserMediaPath(input.uid, input.audioMediaId);
    if (audioInfo && audioInfo.meta.kind === 'audio') {
      audioPath = audioInfo.filePath;
    }
  }

  const tmpOut = createTempWorkPath(input.uid, '.mp4');
  try {
    const rendered = await renderCinemaReelScene({
      outputPath: tmpOut,
      imagePath,
      audioPath,
      durationSec: input.durationSec,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution || '720p',
      motionPreset: input.motionPreset || 'zoom_in',
    });

    const buffer = fs.readFileSync(tmpOut);
    const media = saveUserMedia(input.uid, buffer, {
      mimeType: 'video/mp4',
      originalName: `${input.sceneTitle || 'scene-reel'}.mp4`,
      kind: 'video',
      ext: '.mp4',
    });

    return {
      media,
      durationSec: rendered.durationSec,
      engineUsed: 'ffmpeg-cinema-reel',
    };
  } finally {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
}
