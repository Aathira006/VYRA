import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthedRequest } from './server/auth.ts';
import {
  deleteUserMedia,
  getUserMediaPath,
  inferMediaKind,
  listUserMedia,
  saveUserMedia,
} from './server/storage.ts';
import { classifyGeminiError, hasGeminiKey } from './server/providers/gemini.ts';
import { isFfmpegAvailable } from './server/providers/ffmpegUtils.ts';
import { planStoryToScenes } from './server/providers/storyPlanner.ts';
import { synthesizeSceneDialogue, synthesizeSpeech } from './server/providers/voice.ts';
import { generateSceneVideo } from './server/providers/video.ts';
import { stitchProjectScenes } from './server/providers/stitcher.ts';
import { createJob, getJob, listJobs, updateJob } from './server/jobs.ts';
import {
  BUILTIN_THEMES,
  BUILTIN_VOICES,
  SUPPORTED_LANGUAGES,
  VIDEO_ENGINES,
  VISUAL_STYLES,
} from './src/shared/catalog.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
  'text/plain',
  'text/markdown',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 40 * 1024 * 1024, // 40 MB max per file
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isTextFallback =
      file.mimetype === 'application/octet-stream' &&
      ['.txt', '.md', '.pdf'].includes(ext);
    if (ALLOWED_UPLOAD_MIMES.has(file.mimetype) || isTextFallback) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype || ext}`));
    }
  },
});

// Public health & studio capability metadata (no secrets exposed)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'VYRA AI Studio' });
});

app.get('/api/capabilities', async (_req: Request, res: Response) => {
  const ffmpegAvailable = await isFfmpegAvailable();
  const keyConfigured = hasGeminiKey();
  res.json({
    ffmpegAvailable,
    geminiKeyConfigured: keyConfigured,
    engines: VIDEO_ENGINES.map((engine) => ({
      ...engine,
      ready:
        engine.id === 'ffmpeg-cinema-reel'
          ? ffmpegAvailable
          : keyConfigured,
    })),
    services: {
      storyPlanner: {
        name: 'Gemini Story Planner',
        model: 'gemini-helium',
        configured: keyConfigured,
        tier: 'Free tier compatible',
      },
      voiceSynthesis: {
        name: 'Gemini AI Voices (TTS)',
        model: 'gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts',
        configured: keyConfigured,
        tier: 'Free tier compatible',
      },
      videoStitching: {
        name: 'Server Video Assembly & Audio Mixing',
        engine: 'FFmpeg H.264 / AAC',
        configured: ffmpegAvailable,
        tier: 'Built-in (no extra cost)',
      },
      aiVideoGeneration: {
        name: 'Generative AI Video (Omni Flash / Veo)',
        model: 'gemini-omni-1.2-flash',
        configured: keyConfigured,
        requiresPaidKey: true,
        tier: 'Requires billing-enabled API key in Settings > Secrets',
      },
    },
    themes: BUILTIN_THEMES,
    visualStyles: VISUAL_STYLES,
    languages: SUPPORTED_LANGUAGES,
    voices: BUILTIN_VOICES,
  });
});

// Real authenticated file uploads
app.post(
  '/api/upload',
  requireAuth,
  upload.array('files', 10),
  (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files were uploaded.' });
        return;
      }

      const saved = files.map((file) => {
        let mimeType = file.mimetype;
        const ext = path.extname(file.originalname).toLowerCase();
        if (mimeType === 'application/octet-stream') {
          if (ext === '.pdf') mimeType = 'application/pdf';
          else if (ext === '.md') mimeType = 'text/markdown';
          else mimeType = 'text/plain';
        }
        return saveUserMedia(uid, file.buffer, {
          mimeType,
          originalName: file.originalname,
          kind: inferMediaKind(mimeType),
        });
      });

      res.status(201).json({ files: saved });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      res.status(400).json({ error: msg });
    }
  }
);

// List current user's stored media metadata
app.get('/api/media', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const media = listUserMedia(req.user!.uid);
    res.json({ media });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list media.' });
  }
});

// Serve user-owned media file securely (no cross-user leaks)
app.get('/api/media/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const found = getUserMediaPath(uid, String(req.params.id));
    if (!found) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    const stat = fs.statSync(found.filePath);
    const total = stat.size;
    const range = req.headers.range;
    const safeName = found.meta.originalName.replace(/["\r\n]/g, '_');

    res.setHeader('Content-Type', found.meta.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
        if (start <= end && start < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(found.filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(found.filePath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to serve media.' });
  }
});

app.delete('/api/media/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const deleted = deleteUserMedia(req.user!.uid, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Media file not found.' });
    return;
  }
  res.json({ ok: true });
});

// 1. Real AI Story-to-Scene Planner
app.post('/api/ai/plan-story', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const attachmentMediaIds = Array.isArray(body.attachmentMediaIds)
      ? body.attachmentMediaIds.filter((x): x is string => typeof x === 'string')
      : [];

    if (!prompt && attachmentMediaIds.length === 0) {
      res.status(400).json({ error: 'Enter a story prompt or upload a script/reference file.' });
      return;
    }

    const theme = typeof body.theme === 'string' && body.theme.trim()
      ? body.theme.trim().slice(0, 120)
      : 'Cinematic Realistic';
    const visualStyle = typeof body.visualStyle === 'string' && body.visualStyle.trim()
      ? body.visualStyle.trim().slice(0, 120)
      : 'Cinematic Film (35mm)';
    const aspectRatio =
      body.aspectRatio === '9:16' || body.aspectRatio === '1:1' ? body.aspectRatio : '16:9';
    const targetDurationSec = Number(body.targetDurationSec) || 60;
    const language = typeof body.language === 'string' && body.language.trim()
      ? body.language.trim()
      : 'en-US';
    const videoEngine =
      body.videoEngine === 'gemini-omni-1.2-flash'
        ? 'gemini-omni-1.2-flash'
        : 'ffmpeg-cinema-reel';

    const existingCharacters = Array.isArray(body.existingCharacters)
      ? body.existingCharacters.slice(0, 30)
      : [];

    const plan = await planStoryToScenes({
      uid: req.user!.uid,
      prompt,
      theme,
      visualStyle,
      aspectRatio,
      targetDurationSec,
      language,
      videoEngine,
      existingCharacters,
      attachmentMediaIds,
    });

    res.json({ plan });
  } catch (err) {
    const classified = classifyGeminiError(err, 'Story Planner');
    res.status(classified.status).json({
      error: classified.message,
      code: classified.code,
    });
  }
});

// 2. Real AI Voice Preview & Synthesis
app.post('/api/ai/tts', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const voiceId = typeof body.voiceId === 'string' ? body.voiceId : BUILTIN_VOICES[0].id;
    const language = typeof body.language === 'string' ? body.language : 'en-US';
    const emotion = typeof body.emotion === 'string' ? body.emotion : 'Natural';
    const speed = typeof body.speed === 'number' ? body.speed : 1.0;
    const label = typeof body.label === 'string' ? body.label.slice(0, 80) : 'voice-preview';

    if (!text) {
      res.status(400).json({ error: 'Text is required to generate speech.' });
      return;
    }

    const result = await synthesizeSpeech({
      uid: req.user!.uid,
      text: text.slice(0, 4000),
      voiceId,
      language,
      emotion,
      speed,
      label,
    });

    res.json(result);
  } catch (err) {
    const classified = classifyGeminiError(err, 'Gemini AI Voice (TTS)');
    res.status(classified.status).json({
      error: classified.message,
      code: classified.code,
    });
  }
});

// Scene multi-speaker dialogue synthesis
app.post('/api/ai/tts-scene', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const lines = Array.isArray(body.lines) ? body.lines : [];
    const language = typeof body.language === 'string' ? body.language : 'en-US';
    const speed = typeof body.speed === 'number' ? body.speed : 1.0;
    const label = typeof body.label === 'string' ? body.label.slice(0, 80) : 'scene-audio';

    const cleanLines = lines
      .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
      .map((l) => ({
        speaker: typeof l.speaker === 'string' ? l.speaker : 'Narrator',
        voiceId: typeof l.voiceId === 'string' ? l.voiceId : BUILTIN_VOICES[0].id,
        text: typeof l.text === 'string' ? l.text.slice(0, 1500) : '',
        emotion: typeof l.emotion === 'string' ? l.emotion : 'Natural',
      }))
      .filter((l) => l.text.trim().length > 0);

    if (cleanLines.length === 0) {
      res.status(400).json({ error: 'Provide at least one narration or dialogue line.' });
      return;
    }

    const result = await synthesizeSceneDialogue({
      uid: req.user!.uid,
      lines: cleanLines,
      language,
      speed,
      label,
    });

    res.json(result);
  } catch (err) {
    const classified = classifyGeminiError(err, 'Scene Dialogue TTS');
    res.status(classified.status).json({
      error: classified.message,
      code: classified.code,
    });
  }
});

// 3. Real Scene Video Generation (async job queue — supports Omni Flash & local FFmpeg Cinema Reel)
app.post('/api/ai/generate-scene', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const body = req.body as Record<string, unknown>;
  const projectId = typeof body.projectId === 'string' ? body.projectId : 'workspace';
  const sceneTitle = typeof body.sceneTitle === 'string' ? body.sceneTitle.slice(0, 100) : 'Scene';
  const engineId =
    body.engineId === 'gemini-omni-1.2-flash'
      ? 'gemini-omni-1.2-flash'
      : 'ffmpeg-cinema-reel';
  const visualPrompt = typeof body.visualPrompt === 'string' ? body.visualPrompt.trim() : '';
  const aspectRatio =
    body.aspectRatio === '9:16' || body.aspectRatio === '1:1' ? body.aspectRatio : '16:9';
  const durationSec = Math.max(3, Math.min(25, Number(body.durationSec) || 8));
  const resolution =
    body.resolution === '360p' || body.resolution === '1080p' ? body.resolution : '720p';
  const motionPreset =
    body.motionPreset === 'zoom_out' ||
    body.motionPreset === 'pan_right' ||
    body.motionPreset === 'pan_left'
      ? body.motionPreset
      : 'zoom_in';
  const referenceImageMediaIds = Array.isArray(body.referenceImageMediaIds)
    ? body.referenceImageMediaIds.filter((x): x is string => typeof x === 'string')
    : [];
  const audioMediaId = typeof body.audioMediaId === 'string' ? body.audioMediaId : null;
  const previousInteractionId =
    typeof body.previousInteractionId === 'string' ? body.previousInteractionId : null;

  if (!visualPrompt) {
    res.status(400).json({ error: 'Scene visual prompt is required.' });
    return;
  }

  const job = createJob({
    ownerId: uid,
    projectId,
    kind: 'scene_render',
    label: `Rendering ${sceneTitle}`,
    totalSteps: 1,
  });

  // Execute real work asynchronously in the background
  void (async () => {
    try {
      updateJob(uid, job.id, { status: 'running' });
      const result = await generateSceneVideo({
        uid,
        engineId,
        visualPrompt,
        aspectRatio,
        durationSec,
        resolution,
        motionPreset,
        referenceImageMediaIds,
        audioMediaId,
        previousInteractionId,
        sceneTitle,
      });

      updateJob(uid, job.id, {
        status: 'completed',
        completedSteps: 1,
        result: {
          media: result.media,
          durationSec: result.durationSec,
          engineUsed: result.engineUsed,
          interactionId: result.interactionId || null,
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(
        err,
        engineId === 'gemini-omni-1.2-flash' ? 'Gemini Omni Flash Video' : 'FFmpeg Cinema Reel'
      );
      updateJob(uid, job.id, {
        status: 'failed',
        error: classified.message,
        errorCode: classified.code,
      });
    }
  })();

  res.status(202).json({ job });
});

// 4. Real FFmpeg Project Scene Stitching & Audio Mixing
app.post('/api/ai/stitch-project', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const body = req.body as Record<string, unknown>;
  const projectId = typeof body.projectId === 'string' ? body.projectId : 'workspace';
  const title = typeof body.title === 'string' ? body.title.slice(0, 100) : 'vyra-film';
  const aspectRatio =
    body.aspectRatio === '9:16' || body.aspectRatio === '1:1' ? body.aspectRatio : '16:9';
  const resolution =
    body.resolution === '360p' || body.resolution === '1080p' ? body.resolution : '720p';
  const sceneMediaIds = Array.isArray(body.sceneMediaIds)
    ? body.sceneMediaIds.filter((x): x is string => typeof x === 'string')
    : [];
  const backgroundMusicMediaId =
    typeof body.backgroundMusicMediaId === 'string' ? body.backgroundMusicMediaId : null;
  const musicVolume = typeof body.musicVolume === 'number' ? body.musicVolume : 0.2;

  if (sceneMediaIds.length === 0) {
    res.status(400).json({ error: 'Generate at least one scene clip before combining.' });
    return;
  }

  const job = createJob({
    ownerId: uid,
    projectId,
    kind: 'project_stitch',
    label: `Combining ${sceneMediaIds.length} scenes into final film`,
    totalSteps: sceneMediaIds.length + 1,
  });

  void (async () => {
    try {
      updateJob(uid, job.id, { status: 'running' });
      const result = await stitchProjectScenes({
        uid,
        sceneMediaIds,
        aspectRatio,
        resolution,
        backgroundMusicMediaId,
        musicVolume,
        title,
      });

      updateJob(uid, job.id, {
        status: 'completed',
        completedSteps: sceneMediaIds.length + 1,
        result: {
          media: result.media,
          durationSec: result.durationSec,
          sceneCount: result.sceneCount,
        },
      });
    } catch (err) {
      updateJob(uid, job.id, {
        status: 'failed',
        error: err instanceof Error ? err.message : 'Failed to stitch scenes.',
        errorCode: 'stitch_error',
      });
    }
  })();

  res.status(202).json({ job });
});

// Background Job Status Endpoints
app.get('/api/jobs', requireAuth, (req: AuthedRequest, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  res.json({ jobs: listJobs(req.user!.uid, projectId) });
});

app.get('/api/jobs/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const job = getJob(req.user!.uid, String(req.params.id));
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  res.json({ job });
});

// Upload error handler
app.use((err: Error, _req: Request, res: Response, next: express.NextFunction) => {
  if (err && err.message) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VYRA AI Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
