import fs from 'fs';
import {
  dimensionsForAspect,
  hasAudioStream,
  probeDurationSec,
  runBinary,
} from './ffmpegUtils.ts';
import {
  createTempWorkPath,
  getUserMediaPath,
  saveUserMedia,
  type StoredMediaMeta,
} from '../storage.ts';

export interface StitchVideosInput {
  uid: string;
  sceneMediaIds: string[];
  aspectRatio: '16:9' | '9:16' | '1:1';
  resolution?: '360p' | '720p' | '1080p';
  backgroundMusicMediaId?: string | null;
  musicVolume?: number;
  title?: string;
}

export async function stitchProjectScenes(input: StitchVideosInput): Promise<{
  media: StoredMediaMeta;
  durationSec: number;
  sceneCount: number;
}> {
  if (!input.sceneMediaIds || input.sceneMediaIds.length === 0) {
    throw new Error('At least one rendered scene clip is required to combine the video.');
  }

  const { width, height } = dimensionsForAspect(input.aspectRatio, input.resolution || '720p');
  const tempFiles: string[] = [];
  const normalizedPaths: string[] = [];
  const concatListPath = createTempWorkPath(input.uid, '.txt');
  const stitchedPath = createTempWorkPath(input.uid, '.mp4');
  const finalPath = createTempWorkPath(input.uid, '.mp4');

  try {
    // Normalize every clip to uniform dimensions, fps, pixel format, and stereo 44.1kHz AAC
    for (const mediaId of input.sceneMediaIds) {
      const info = getUserMediaPath(input.uid, mediaId);
      if (!info || info.meta.kind !== 'video') {
        throw new Error(`Missing or invalid video clip (${mediaId}). Regenerate that scene first.`);
      }

      const normPath = createTempWorkPath(input.uid, '.mp4');
      tempFiles.push(normPath);

      const audioExists = await hasAudioStream(info.filePath);
      const args = ['-y', '-i', info.filePath];

      if (audioExists) {
        args.push(
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,fps=24,format=yuv420p`,
          '-af',
          'aresample=44100,aformat=channel_layouts=stereo'
        );
      } else {
        args.push(
          '-f',
          'lavfi',
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,fps=24,format=yuv420p`,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-shortest'
        );
      }

      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '22',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        normPath
      );

      await runBinary('ffmpeg', args, 180_000);
      normalizedPaths.push(normPath);
    }

    const concatText = normalizedPaths
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join('\n');
    fs.writeFileSync(concatListPath, concatText, 'utf-8');

    await runBinary(
      'ffmpeg',
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        stitchedPath,
      ],
      180_000
    );

    let outputFilePath = stitchedPath;

    // Optional background music mix with gentle ducking
    if (input.backgroundMusicMediaId) {
      const musicInfo = getUserMediaPath(input.uid, input.backgroundMusicMediaId);
      if (musicInfo && musicInfo.meta.kind === 'audio') {
        const vol = Math.max(0.05, Math.min(0.6, input.musicVolume ?? 0.2));
        await runBinary(
          'ffmpeg',
          [
            '-y',
            '-i',
            stitchedPath,
            '-stream_loop',
            '-1',
            '-i',
            musicInfo.filePath,
            '-filter_complex',
            `[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=${vol.toFixed(2)}[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
            '-map',
            '0:v:0',
            '-map',
            '[aout]',
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '160k',
            '-shortest',
            '-movflags',
            '+faststart',
            finalPath,
          ],
          180_000
        );
        outputFilePath = finalPath;
      }
    }

    const durationSec = await probeDurationSec(outputFilePath);
    const finalBuffer = fs.readFileSync(outputFilePath);
    const safeTitle = (input.title || 'vyra-film').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60);

    const media = saveUserMedia(input.uid, finalBuffer, {
      mimeType: 'video/mp4',
      originalName: `${safeTitle}.mp4`,
      kind: 'video',
      ext: '.mp4',
    });

    return {
      media,
      durationSec,
      sceneCount: normalizedPaths.length,
    };
  } finally {
    for (const f of [...tempFiles, concatListPath, stitchedPath, finalPath]) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
