import { spawn } from 'child_process';
import fs from 'fs';

export function runBinary(bin: 'ffmpeg' | 'ffprobe', args: string[], timeoutMs = 180_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { shell: false });
    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        proc.kill('SIGKILL');
        reject(new Error(`${bin} timed out after ${Math.round(timeoutMs / 1000)}s`));
      }
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    proc.on('close', (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        if (code === 0) {
          resolve({ stdout, stderr });
        } else {
          const tail = stderr.slice(-600).trim();
          reject(new Error(`${bin} exited with code ${code}: ${tail}`));
        }
      }
    });
  });
}

let cachedFfmpegAvailable: boolean | null = null;

export async function isFfmpegAvailable(): Promise<boolean> {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    await runBinary('ffmpeg', ['-version'], 5000);
    await runBinary('ffprobe', ['-version'], 5000);
    cachedFfmpegAvailable = true;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

export async function probeDurationSec(filePath: string): Promise<number> {
  if (!fs.existsSync(filePath)) return 0;
  const { stdout } = await runBinary('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const parsed = parseFloat(stdout.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export async function hasAudioStream(filePath: string): Promise<boolean> {
  const { stdout } = await runBinary('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'a',
    '-show_entries',
    'stream=index',
    '-of',
    'csv=p=0',
    filePath,
  ]);
  return stdout.trim().length > 0;
}

export async function adjustAudioSpeed(inputPath: string, outputPath: string, speed: number): Promise<void> {
  const clamped = Math.max(0.65, Math.min(1.6, speed));
  await runBinary('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-filter:a',
    `atempo=${clamped.toFixed(2)}`,
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
}

export function dimensionsForAspect(aspectRatio: '16:9' | '9:16' | '1:1', resolution: '360p' | '720p' | '1080p' = '720p'): { width: number; height: number } {
  const scale = resolution === '1080p' ? 1.5 : resolution === '360p' ? 0.5 : 1;
  if (aspectRatio === '9:16') {
    return {
      width: Math.round((720 * scale) / 2) * 2,
      height: Math.round((1280 * scale) / 2) * 2,
    };
  }
  if (aspectRatio === '1:1') {
    const s = Math.round((720 * scale) / 2) * 2;
    return { width: s, height: s };
  }
  return {
    width: Math.round((1280 * scale) / 2) * 2,
    height: Math.round((720 * scale) / 2) * 2,
  };
}

/**
 * Generates a real playable MP4 scene using FFmpeg Ken Burns camera motion
 * from an input image (or a moody obsidian cinematic plate if no image is supplied),
 * optionally muxed with real TTS audio.
 */
export async function renderCinemaReelScene(params: {
  outputPath: string;
  imagePath?: string | null;
  audioPath?: string | null;
  durationSec: number;
  aspectRatio: '16:9' | '9:16' | '1:1';
  resolution?: '360p' | '720p' | '1080p';
  motionPreset?: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
  accentColorHex?: string;
}): Promise<{ durationSec: number }> {
  const fps = 24;
  const { width, height } = dimensionsForAspect(params.aspectRatio, params.resolution || '720p');

  let duration = Math.max(3, Math.min(30, Math.round(params.durationSec)));
  if (params.audioPath && fs.existsSync(params.audioPath)) {
    const audioDur = await probeDurationSec(params.audioPath);
    if (audioDur > 0.5) {
      duration = Math.max(duration, Math.ceil(audioDur + 0.6));
    }
  }

  const totalFrames = duration * fps;
  const preset = params.motionPreset || 'zoom_in';
  let zoomExpr = `min(zoom+0.0012,1.18)`;
  let xExpr = `iw/2-(iw/zoom/2)`;
  let yExpr = `ih/2-(ih/zoom/2)`;

  if (preset === 'zoom_out') {
    zoomExpr = `if(eq(on,1),1.16,max(zoom-0.0010,1.0))`;
  } else if (preset === 'pan_right') {
    zoomExpr = `1.12`;
    xExpr = `(iw-iw/zoom)*on/${totalFrames}`;
  } else if (preset === 'pan_left') {
    zoomExpr = `1.12`;
    xExpr = `(iw-iw/zoom)*(1-on/${totalFrames})`;
  }

  const args: string[] = ['-y'];

  if (params.imagePath && fs.existsSync(params.imagePath)) {
    args.push('-loop', '1', '-i', params.imagePath);
  } else {
    const hex = (params.accentColorHex || '141122').replace('#', '');
    args.push(
      '-f',
      'lavfi',
      '-i',
      `color=c=0x${hex}:s=${width}x${height}:r=${fps}:d=${duration}`
    );
  }

  if (params.audioPath && fs.existsSync(params.audioPath)) {
    args.push('-i', params.audioPath);
  } else {
    args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  }

  const videoFilter =
    params.imagePath && fs.existsSync(params.imagePath)
      ? `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${totalFrames}:s=${width}x${height}:fps=${fps},eq=contrast=1.04:saturation=1.06,fade=t=in:st=0:d=0.45,fade=t=out:st=${Math.max(0.5, duration - 0.5).toFixed(2)}:d=0.45,format=yuv420p`
      : `vignette=PI/4,fade=t=in:st=0:d=0.45,fade=t=out:st=${Math.max(0.5, duration - 0.5).toFixed(2)}:d=0.45,format=yuv420p`;

  args.push(
    '-filter_complex',
    `[0:v]${videoFilter}[v];[1:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${duration}[a]`,
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-t',
    String(duration),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-r',
    String(fps),
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    params.outputPath
  );

  await runBinary('ffmpeg', args, 180_000);
  const actualDuration = await probeDurationSec(params.outputPath);
  return { durationSec: actualDuration || duration };
}
