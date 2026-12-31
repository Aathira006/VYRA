import fs from 'fs';
import { audioAi } from './gemini.ts';
import { BUILTIN_VOICES } from '../../src/shared/catalog.ts';
import { adjustAudioSpeed, isFfmpegAvailable, probeDurationSec } from './ffmpegUtils.ts';
import { createTempWorkPath, saveUserMedia, type StoredMediaMeta } from '../storage.ts';

export interface SynthesizeSpeechInput {
  uid: string;
  text: string;
  voiceId: string;
  language?: string;
  emotion?: string;
  speed?: number;
  label?: string;
}

export interface SynthesizeDialogueInput {
  uid: string;
  lines: Array<{
    speaker: string;
    voiceId: string;
    text: string;
    emotion?: string;
  }>;
  language?: string;
  speed?: number;
  label?: string;
}

function resolveVoice(voiceId: string) {
  return BUILTIN_VOICES.find((v) => v.id === voiceId) ?? BUILTIN_VOICES[0];
}

export async function synthesizeSpeech(input: SynthesizeSpeechInput): Promise<{
  media: StoredMediaMeta;
  durationSec: number;
}> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error('Speech text cannot be empty.');
  }

  const preset = resolveVoice(input.voiceId);
  const styleParts = [preset.defaultStyle];
  if (input.emotion && input.emotion !== 'Natural') {
    styleParts.push(`Emotional delivery: ${input.emotion}`);
  }
  const style = styleParts.join('. ');
  const model =
    preset.modelTier === 'expressive' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

  const interaction = await audioAi.interactions.create({
    model,
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: input.language || 'en-US',
          voice: preset.geminiVoice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('No audio returned from the Gemini TTS service.');
  }

  let wavBuffer = Buffer.from(audio.data, 'base64');
  const speed = typeof input.speed === 'number' ? input.speed : 1.0;

  // Apply speaking speed adjustment with real FFmpeg when speed differs noticeably from 1.0
  let durationSec = 0;
  const ffmpegOk = await isFfmpegAvailable();
  if (ffmpegOk) {
    const tmpIn = createTempWorkPath(input.uid, '.wav');
    const tmpOut = createTempWorkPath(input.uid, '.wav');
    try {
      fs.writeFileSync(tmpIn, wavBuffer);
      if (Math.abs(speed - 1.0) >= 0.05) {
        await adjustAudioSpeed(tmpIn, tmpOut, speed);
        wavBuffer = fs.readFileSync(tmpOut);
        durationSec = await probeDurationSec(tmpOut);
      } else {
        durationSec = await probeDurationSec(tmpIn);
      }
    } finally {
      if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    }
  }

  const media = saveUserMedia(input.uid, wavBuffer, {
    mimeType: audio.mime_type || 'audio/wav',
    originalName: `${input.label || preset.name}.wav`,
    kind: 'audio',
    ext: '.wav',
  });

  return { media, durationSec };
}

export async function synthesizeSceneDialogue(input: SynthesizeDialogueInput): Promise<{
  media: StoredMediaMeta;
  durationSec: number;
}> {
  const validLines = input.lines.filter((l) => l.text && l.text.trim().length > 0);
  if (validLines.length === 0) {
    throw new Error('No dialogue or narration text provided for this scene.');
  }

  // Single speaker uses the streamlined standard TTS path
  if (validLines.length === 1) {
    const line = validLines[0];
    return synthesizeSpeech({
      uid: input.uid,
      text: line.text,
      voiceId: line.voiceId,
      language: input.language,
      emotion: line.emotion,
      speed: input.speed,
      label: input.label || line.speaker,
    });
  }

  // Multi-speaker screenplay synthesis using gemini-3.8-flash-tts
  const uniqueSpeakers = new Map<string, string>();
  for (const line of validLines) {
    const name = line.speaker.trim() || 'Narrator';
    if (!uniqueSpeakers.has(name)) {
      uniqueSpeakers.set(name, resolveVoice(line.voiceId).geminiVoice);
    }
  }

  // Gemini dual-speaker config works cleanly with up to 2 distinct speakers; if >2, concatenate per-line clips via FFmpeg
  if (uniqueSpeakers.size <= 2) {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-tts',
      input: validLines.map((line) => {
        const speaker = line.speaker.trim() || 'Narrator';
        const preset = resolveVoice(line.voiceId);
        return {
          type: 'text' as const,
          text: `${speaker}: ${line.text.trim()}`,
          annotations: [
            {
              type: 'speech_metadata' as const,
              speaker,
              style: [preset.defaultStyle, line.emotion && line.emotion !== 'Natural' ? line.emotion : '']
                .filter(Boolean)
                .join('. '),
            },
          ],
        };
      }),
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: {
          speakers: Array.from(uniqueSpeakers.entries()).map(([speaker, voice]) => ({
            speaker,
            voice,
          })),
        },
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error('No multi-speaker audio returned from Gemini TTS.');
    }

    let wavBuffer = Buffer.from(audio.data, 'base64');
    let durationSec = 0;
    const speed = typeof input.speed === 'number' ? input.speed : 1.0;
    if (await isFfmpegAvailable()) {
      const tmpIn = createTempWorkPath(input.uid, '.wav');
      const tmpOut = createTempWorkPath(input.uid, '.wav');
      try {
        fs.writeFileSync(tmpIn, wavBuffer);
        if (Math.abs(speed - 1.0) >= 0.05) {
          await adjustAudioSpeed(tmpIn, tmpOut, speed);
          wavBuffer = fs.readFileSync(tmpOut);
          durationSec = await probeDurationSec(tmpOut);
        } else {
          durationSec = await probeDurationSec(tmpIn);
        }
      } finally {
        if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      }
    }

    const media = saveUserMedia(input.uid, wavBuffer, {
      mimeType: audio.mime_type || 'audio/wav',
      originalName: `${input.label || 'scene-dialogue'}.wav`,
      kind: 'audio',
      ext: '.wav',
    });

    return { media, durationSec };
  }

  // Fallback for 3+ speakers: synthesize each line with its assigned voice and concatenate cleanly via FFmpeg
  const { runBinary } = await import('./ffmpegUtils.ts');
  const tempFiles: string[] = [];
  const concatListPath = createTempWorkPath(input.uid, '.txt');
  const mergedOut = createTempWorkPath(input.uid, '.wav');

  try {
    for (const line of validLines) {
      const synth = await synthesizeSpeech({
        uid: input.uid,
        text: line.text,
        voiceId: line.voiceId,
        language: input.language,
        emotion: line.emotion,
        speed: input.speed,
        label: line.speaker,
      });
      const { getUserMediaPath } = await import('../storage.ts');
      const resolved = getUserMediaPath(input.uid, synth.media.id);
      if (resolved) {
        tempFiles.push(resolved.filePath);
      }
    }

    const listBody = tempFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(concatListPath, listBody, 'utf-8');
    await runBinary('ffmpeg', [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-ar',
      '24000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      mergedOut,
    ]);

    const wavBuffer = fs.readFileSync(mergedOut);
    const durationSec = await probeDurationSec(mergedOut);
    const media = saveUserMedia(input.uid, wavBuffer, {
      mimeType: 'audio/wav',
      originalName: `${input.label || 'scene-dialogue'}.wav`,
      kind: 'audio',
      ext: '.wav',
    });
    return { media, durationSec };
  } finally {
    if (fs.existsSync(concatListPath)) fs.unlinkSync(concatListPath);
    if (fs.existsSync(mergedOut)) fs.unlinkSync(mergedOut);
  }
}
