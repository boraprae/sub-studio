import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  SubtitleCue,
  SubtitleStyle,
  serializeAss,
  serializeSrt,
} from './subtitles.js';

export interface VideoMetadata {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number;
  sizeBytes: number;
  formatName: string;
  pixelFormat: string;
}

export type ExportMode = 'soft-mkv' | 'soft-mp4' | 'hard-mp4';
export type HardSubQuality = 'visually-lossless' | 'high' | 'balanced';
export type EncoderPreference = 'cpu' | 'nvenc';

export interface LogoConfig {
  enabled: boolean;
  fileName: string;
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  widthPx: number;
  opacity: number; // 0.1..1
  marginX: number;
  marginY: number;
}

export interface ExportRequest {
  videoPath: string;
  outputBaseName: string;
  mode: ExportMode;
  quality: HardSubQuality;
  encoder: EncoderPreference;
  cues: SubtitleCue[];
  style: SubtitleStyle;
  logo?: LogoConfig;
}

export interface ExportJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  mode: ExportMode;
  progress: number; // 0..100
  speed: string;
  currentTimeSec: number;
  durationSec: number;
  outputPath: string;
  outputFileName: string;
  outputMeta?: VideoMetadata;
  sourceMeta?: VideoMetadata;
  error?: string;
  startedAt: number;
  finishedAt?: number;
  commandPreview: string;
}

export interface FontOption {
  family: string;
  label: string;
  category: 'looped' | 'modern' | 'system';
  fileName: string;
  filePath: string;
  isBundled: boolean;
}

const ROOT_DIR = path.resolve(process.cwd());
export const FONTS_DIR = path.join(ROOT_DIR, 'fonts');
export const LOGOS_DIR = path.join(ROOT_DIR, 'logos');
export const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');
export const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
export const WORKSPACE_DIR = path.join(ROOT_DIR, 'workspace');
export const JOBS_TMP_DIR = path.join(ROOT_DIR, '.tmp-jobs');

for (const dir of [FONTS_DIR, LOGOS_DIR, EXPORTS_DIR, UPLOADS_DIR, WORKSPACE_DIR, JOBS_TMP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const IMAGE_EXTS = new Set(['.png', '.webp', '.jpg', '.jpeg']);

export function getAvailableLogos(): Array<{ fileName: string; url: string; sizeBytes: number }> {
  if (!fs.existsSync(LOGOS_DIR)) return [];
  return fs
    .readdirSync(LOGOS_DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => {
      const fullPath = path.join(LOGOS_DIR, e.name);
      return {
        fileName: e.name,
        url: `/logos/${encodeURIComponent(e.name)}`,
        sizeBytes: fs.statSync(fullPath).size,
      };
    });
}

let cachedBins: { ffmpeg: string | null; ffprobe: string | null; version: string | null; nvenc: boolean } | null = null;

function findExecutableInDir(baseDir: string, exeName: string, maxDepth = 4): string | null {
  if (!baseDir || !fs.existsSync(baseDir)) return null;
  const queue: Array<{ dir: string; depth: number }> = [{ dir: baseDir, depth: 0 }];
  while (queue.length > 0) {
    const current = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current.dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === exeName.toLowerCase()) {
        return fullPath;
      }
      if (entry.isDirectory() && current.depth < maxDepth) {
        queue.push({ dir: fullPath, depth: current.depth + 1 });
      }
    }
  }
  return null;
}

function testExecutable(binPath: string): string | null {
  try {
    const out = execFileSync(binPath, ['-version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
    const firstLine = out.split(/\r?\n/)[0]?.trim() || 'ffmpeg';
    return firstLine;
  } catch {
    return null;
  }
}

function resolveBinary(name: 'ffmpeg' | 'ffprobe'): string | null {
  const envKey = name === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH';
  const exe = process.platform === 'win32' ? `${name}.exe` : name;

  const candidates: string[] = [];
  if (process.env[envKey]) candidates.push(process.env[envKey]!);
  candidates.push(name);

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    if (localAppData) {
      candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', exe));
      const wingetPkgs = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
      if (fs.existsSync(wingetPkgs)) {
        try {
          for (const folder of fs.readdirSync(wingetPkgs)) {
            if (folder.toLowerCase().includes('ffmpeg')) {
              const found = findExecutableInDir(path.join(wingetPkgs, folder), exe, 4);
              if (found) candidates.push(found);
            }
          }
        } catch {
          // ignore
        }
      }
    }
    candidates.push(
      `C:\\ffmpeg\\bin\\${exe}`,
      `C:\\Program Files\\ffmpeg\\bin\\${exe}`,
      `C:\\ProgramData\\chocolatey\\bin\\${exe}`
    );
  }

  for (const candidate of candidates) {
    if (candidate !== name && !fs.existsSync(candidate)) continue;
    if (testExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function checkNvencAvailable(ffmpegPath: string): boolean {
  try {
    const encoders = execFileSync(ffmpegPath, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (!encoders.includes('h264_nvenc')) return false;
    // Actually smoke-test 1 blank frame to ensure NVIDIA driver supports NVENC
    execFileSync(
      ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=256x256:d=0.1',
        '-c:v',
        'h264_nvenc',
        '-f',
        'null',
        '-',
      ],
      { timeout: 8000, windowsHide: true, stdio: 'ignore' }
    );
    return true;
  } catch {
    return false;
  }
}

export function getFfmpegStatus(forceRefresh = false) {
  if (cachedBins && !forceRefresh) return cachedBins;
  const ffmpeg = resolveBinary('ffmpeg');
  let ffprobe = resolveBinary('ffprobe');
  if (!ffprobe && ffmpeg && path.isAbsolute(ffmpeg)) {
    const sibling = path.join(path.dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (fs.existsSync(sibling)) ffprobe = sibling;
  }
  const version = ffmpeg ? testExecutable(ffmpeg) : null;
  const nvenc = ffmpeg ? checkNvencAvailable(ffmpeg) : false;
  cachedBins = { ffmpeg, ffprobe, version, nvenc };
  return cachedBins;
}

export function getAvailableFonts(): FontOption[] {
  const bundledSpecs: Array<{
    family: string;
    label: string;
    category: 'looped' | 'modern';
    fileName: string;
  }> = [
    // Looped Thai fonts (ฟอนต์ไทยแบบมีหัว)
    {
      family: 'IBM Plex Sans Thai Looped',
      label: 'IBM Plex Sans Thai Looped (มีหัว ทันสมัย คมอ่านง่ายมาก)',
      category: 'looped',
      fileName: 'IBMPlexSansThaiLooped-Bold.ttf',
    },
    {
      family: 'Sarabun',
      label: 'Sarabun (มีหัว สไตล์มาตรฐาน อ่านสบายตา)',
      category: 'looped',
      fileName: 'Sarabun-Bold.ttf',
    },
    {
      family: 'Maitree',
      label: 'Maitree (มีหัว หนาชัด สไตล์คลาสสิก)',
      category: 'looped',
      fileName: 'Maitree-Bold.ttf',
    },
    {
      family: 'Taviraj',
      label: 'Taviraj (มีหัว เรียบหรู สไตล์สารคดี/ภาพยนตร์)',
      category: 'looped',
      fileName: 'Taviraj-Bold.ttf',
    },
    {
      family: 'Itim',
      label: 'Itim (มีหัว ลายมือน่ารัก เหมาะกับซับแทรก/Vlog)',
      category: 'looped',
      fileName: 'Itim-Regular.ttf',
    },
    {
      family: 'Sriracha',
      label: 'Sriracha (มีหัว ลายมือพู่กัน สไตล์วาไรตี้)',
      category: 'looped',
      fileName: 'Sriracha-Regular.ttf',
    },
    // Modern Loopless Thai fonts (ฟอนต์ไทยแบบไม่มีหัว)
    {
      family: 'Kanit',
      label: 'Kanit (ไม่มีหัว ทันสมัย คมชัด เหมาะกับ YouTube)',
      category: 'modern',
      fileName: 'Kanit-Bold.ttf',
    },
    {
      family: 'Prompt',
      label: 'Prompt (ไม่มีหัว กลมสะอาดตา อ่านง่าย)',
      category: 'modern',
      fileName: 'Prompt-Bold.ttf',
    },
    {
      family: 'Noto Sans Thai',
      label: 'Noto Sans Thai (ไม่มีหัว มาตรฐาน Google / Netflix)',
      category: 'modern',
      fileName: 'NotoSansThai-Bold.ttf',
    },
  ];

  const available: FontOption[] = [];
  for (const spec of bundledSpecs) {
    const fullPath = path.join(FONTS_DIR, spec.fileName);
    if (fs.existsSync(fullPath)) {
      available.push({
        ...spec,
        filePath: fullPath,
        isBundled: true,
      });
    }
  }

  available.push(
    {
      family: 'Leelawadee UI',
      label: 'Leelawadee UI (ไม่มีหัว มาตรฐาน Windows)',
      category: 'system',
      fileName: '',
      filePath: '',
      isBundled: false,
    },
    {
      family: 'Tahoma',
      label: 'Tahoma (มีหัว คลาสสิกมาตรฐาน Windows)',
      category: 'system',
      fileName: '',
      filePath: '',
      isBundled: false,
    }
  );

  return available;
}

export async function probeVideo(videoPath: string): Promise<VideoMetadata> {
  const { ffprobe } = getFfmpegStatus();
  if (!ffprobe) {
    throw new Error('ไม่พบ ffprobe ในเครื่อง กรุณาติดตั้ง FFmpeg ก่อน');
  }

  const stat = fs.statSync(videoPath);

  const rawJson = await new Promise<string>((resolve, reject) => {
    const proc = spawn(
      ffprobe,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', videoPath],
      { windowsHide: true }
    );
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`ffprobe exited with code ${code}: ${stderr}`));
    });
  });

  const parsed = JSON.parse(rawJson);
  const streams: Array<Record<string, unknown>> = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video') || {};
  const audioStream = streams.find((s) => s.codec_type === 'audio') || {};
  const format = (parsed.format || {}) as Record<string, unknown>;

  let fps = 30;
  const rFrameRate = String(videoStream.avg_frame_rate || videoStream.r_frame_rate || '30/1');
  if (rFrameRate.includes('/')) {
    const [num, den] = rFrameRate.split('/').map(Number);
    if (num > 0 && den > 0) fps = Number((num / den).toFixed(2));
  } else if (Number(rFrameRate) > 0) {
    fps = Number(rFrameRate);
  }

  const durationSec = Number(format.duration || videoStream.duration || 0);
  const bitRateBits = Number(format.bit_rate || videoStream.bit_rate || 0);

  return {
    width: Number(videoStream.width || 1920),
    height: Number(videoStream.height || 1080),
    durationSec,
    fps,
    videoCodec: String(videoStream.codec_name || 'unknown'),
    audioCodec: String(audioStream.codec_name || 'none'),
    bitrateKbps: bitRateBits > 0 ? Math.round(bitRateBits / 1000) : 0,
    sizeBytes: stat.size,
    formatName: String(format.format_name || ''),
    pixelFormat: String(videoStream.pix_fmt || 'yuv420p'),
  };
}

const jobs = new Map<string, ExportJob>();

export function getExportJob(jobId: string): ExportJob | undefined {
  return jobs.get(jobId);
}

export function listExportJobs(): ExportJob[] {
  return Array.from(jobs.values()).sort((a, b) => b.startedAt - a.startedAt).slice(0, 20);
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'video_thaisub';
}

function parseFfmpegTimeToSec(line: string): number | null {
  const match = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

const MP4_COPYABLE_AUDIO = new Set(['aac', 'mp3', 'ac3', 'eac3', 'alac']);

export async function startExportJob(req: ExportRequest): Promise<ExportJob> {
  const status = getFfmpegStatus();
  if (!status.ffmpeg) {
    throw new Error('ไม่พบ FFmpeg ในเครื่อง กรุณาติดตั้ง FFmpeg ก่อน');
  }
  if (!fs.existsSync(req.videoPath)) {
    throw new Error(`ไม่พบไฟล์วิดีโอต้นทาง: ${req.videoPath}`);
  }

  const sourceMeta = await probeVideo(req.videoPath);
  const jobId = crypto.randomBytes(6).toString('hex');
  const jobDir = path.join(JOBS_TMP_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const safeBase = sanitizeFileName(req.outputBaseName);
  const timestampTag = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const ext = req.mode === 'soft-mkv' ? '.mkv' : '.mp4';
  const suffix = req.mode === 'hard-mp4' ? '_TH_hardsub' : '_TH_softsub';
  const outputFileName = `${safeBase}${suffix}_${timestampTag}${ext}`;
  const outputPath = path.join(EXPORTS_DIR, outputFileName);

  const assContent = serializeAss(req.cues, req.style, {
    width: sourceMeta.width,
    height: sourceMeta.height,
  });
  const srtContent = serializeSrt(req.cues, req.style.bilingual ? 'bilingual' : 'thai');

  const assPath = path.join(jobDir, 'sub.ass');
  const srtPath = path.join(jobDir, 'sub.srt');
  fs.writeFileSync(assPath, assContent, 'utf8');
  fs.writeFileSync(srtPath, srtContent, 'utf8');

  // Also save standalone .srt and .ass next to exported video for user reuse (e.g., YouTube / Aegisub)
  fs.writeFileSync(path.join(EXPORTS_DIR, `${safeBase}_TH_${timestampTag}.srt`), srtContent, 'utf8');
  fs.writeFileSync(path.join(EXPORTS_DIR, `${safeBase}_TH_${timestampTag}.ass`), assContent, 'utf8');

  const args: string[] = ['-y', '-hide_banner'];
  const canCopyAudioToMp4 = MP4_COPYABLE_AUDIO.has(sourceMeta.audioCodec.toLowerCase());

  if (req.mode === 'soft-mkv') {
    args.push('-i', req.videoPath, '-i', 'sub.ass');
    args.push('-map', '0:v', '-map', '0:a?', '-map', '1:0');
    args.push('-c:v', 'copy', '-c:a', 'copy', '-c:s', 'ass');
    args.push(
      '-metadata:s:s:0',
      'language=tha',
      '-metadata:s:s:0',
      'title=Thai (Sub Studio)',
      '-disposition:s:0',
      'default'
    );
    // Attach all bundled TTF fonts used by global style or per-cue overrides
    const usedFamilies = new Set<string>([req.style.fontFamily.toLowerCase()]);
    for (const cue of req.cues) {
      if (cue.styleOverride?.fontFamily) {
        usedFamilies.add(cue.styleOverride.fontFamily.toLowerCase());
      }
    }
    const availableFonts = getAvailableFonts();
    let attachIndex = 0;
    for (const font of availableFonts) {
      if (font.isBundled && usedFamilies.has(font.family.toLowerCase()) && fs.existsSync(font.filePath)) {
        args.push(
          '-attach',
          font.filePath,
          `-metadata:s:t:${attachIndex}`,
          'mimetype=application/x-truetype-font'
        );
        attachIndex += 1;
      }
    }
    args.push(outputPath);
  } else if (req.mode === 'soft-mp4') {
    args.push('-i', req.videoPath, '-i', 'sub.srt');
    args.push('-map', '0:v', '-map', '0:a?', '-map', '1:0');
    args.push('-c:v', 'copy');
    if (canCopyAudioToMp4 || sourceMeta.audioCodec === 'none') {
      args.push('-c:a', 'copy');
    } else {
      args.push('-c:a', 'aac', '-b:a', '192k');
    }
    args.push(
      '-c:s',
      'mov_text',
      '-metadata:s:s:0',
      'language=tha',
      '-metadata:s:s:0',
      'title=Thai',
      '-disposition:s:0',
      'default',
      '-movflags',
      '+faststart',
      outputPath
    );
  } else {
    // hard-mp4: burn-in .ASS (+ optional logo watermark) using relative path & fontsdir to avoid Windows colon-escaping issues
    const useNvenc = req.encoder === 'nvenc' && status.nvenc;
    const logo = req.logo;
    const logoFileName = logo?.enabled && logo.fileName ? path.basename(logo.fileName) : '';
    const logoPath = logoFileName ? path.join(LOGOS_DIR, logoFileName) : '';
    const hasLogo = Boolean(logo?.enabled && logoPath && fs.existsSync(logoPath));

    args.push('-i', req.videoPath);

    if (hasLogo && logo) {
      args.push('-i', logoPath);
      // Scale logo size & corner margins proportionally to video height (1080p reference)
      // so the logo sits at the exact same visual position on 720p, 1080p, 4K, or vertical videos
      const resScale = (sourceMeta.height || 1080) / 1080;
      const targetW = Math.max(20, Math.min(1200, Math.round((logo.widthPx || 106) * resScale)));
      const alpha = Math.max(0.05, Math.min(1, Number(logo.opacity ?? 0.92))).toFixed(2);
      const mx = Math.max(0, Math.round((logo.marginX ?? 48) * resScale));
      const my = Math.max(0, Math.round((logo.marginY ?? 40) * resScale));

      let xExpr = `${mx}`;
      let yExpr = `${my}`;
      if (logo.position === 'top-right') {
        xExpr = `W-w-${mx}`;
        yExpr = `${my}`;
      } else if (logo.position === 'bottom-right') {
        xExpr = `W-w-${mx}`;
        yExpr = `H-h-${my}`;
      } else if (logo.position === 'bottom-left') {
        xExpr = `${mx}`;
        yExpr = `H-h-${my}`;
      }

      const filterComplex = [
        `[0:v]ass=sub.ass:fontsdir=../../fonts[subbed]`,
        `[1:v]scale=${targetW}:-1:flags=lanczos,format=rgba,colorchannelmixer=aa=${alpha}[wm]`,
        `[subbed][wm]overlay=${xExpr}:${yExpr}:format=auto[outv]`,
      ].join(';');

      args.push('-filter_complex', filterComplex);
      args.push('-map', '[outv]', '-map', '0:a?');
    } else {
      args.push('-vf', 'ass=sub.ass:fontsdir=../../fonts');
      args.push('-map', '0:v:0', '-map', '0:a?');
    }

    if (useNvenc) {
      const cq = req.quality === 'visually-lossless' ? '18' : req.quality === 'high' ? '20' : '23';
      const preset = req.quality === 'visually-lossless' ? 'p6' : 'p5';
      const srcKbps = sourceMeta.bitrateKbps > 0 ? sourceMeta.bitrateKbps : 5000;
      const maxRateKbps =
        req.quality === 'visually-lossless'
          ? Math.max(Math.round(srcKbps * 1.6), 8000)
          : req.quality === 'high'
            ? Math.max(Math.round(srcKbps * 1.25), 5500)
            : Math.max(Math.round(srcKbps * 0.95), 3500);
      args.push(
        '-c:v',
        'h264_nvenc',
        '-preset',
        preset,
        '-rc',
        'vbr',
        '-cq',
        cq,
        '-b:v',
        '0',
        '-maxrate',
        `${maxRateKbps}k`,
        '-bufsize',
        `${maxRateKbps * 2}k`,
        '-profile:v',
        'high'
      );
    } else {
      const crf = req.quality === 'visually-lossless' ? '16' : req.quality === 'high' ? '18' : '21';
      const preset = req.quality === 'visually-lossless' ? 'medium' : 'fast';
      args.push('-c:v', 'libx264', '-crf', crf, '-preset', preset, '-profile:v', 'high');
    }

    args.push('-pix_fmt', 'yuv420p');
    if (canCopyAudioToMp4 || sourceMeta.audioCodec === 'none') {
      args.push('-c:a', 'copy');
    } else {
      args.push('-c:a', 'aac', '-b:a', '192k');
    }
    args.push('-movflags', '+faststart', outputPath);
  }

  const job: ExportJob = {
    id: jobId,
    status: 'running',
    mode: req.mode,
    progress: 0,
    speed: '',
    currentTimeSec: 0,
    durationSec: sourceMeta.durationSec || 1,
    outputPath,
    outputFileName,
    sourceMeta,
    startedAt: Date.now(),
    commandPreview: `ffmpeg ${args.join(' ')}`,
  };
  jobs.set(jobId, job);

  const proc = spawn(status.ffmpeg, args, {
    cwd: jobDir,
    windowsHide: true,
  });

  let stderrTail = '';
  proc.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString();
    stderrTail = (stderrTail + text).slice(-4000);
    const lines = text.split(/[\r\n]+/);
    for (const line of lines) {
      const timeSec = parseFfmpegTimeToSec(line);
      if (timeSec !== null) {
        job.currentTimeSec = timeSec;
        if (job.durationSec > 0) {
          job.progress = Math.min(99, Math.round((timeSec / job.durationSec) * 100));
        }
      }
      const speedMatch = line.match(/speed=\s*([\d.]+x)/);
      if (speedMatch) {
        job.speed = speedMatch[1];
      }
    }
  });

  proc.on('error', (err) => {
    job.status = 'error';
    job.error = err.message;
    job.finishedAt = Date.now();
  });

  proc.on('close', async (code) => {
    try {
      fs.rmSync(jobDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }

    if (code === 0 && fs.existsSync(outputPath)) {
      job.progress = 100;
      job.status = 'done';
      job.finishedAt = Date.now();
      try {
        job.outputMeta = await probeVideo(outputPath);
      } catch {
        // ignore probe error
      }
    } else {
      job.status = 'error';
      job.finishedAt = Date.now();
      const tailLines = stderrTail.trim().split(/\r?\n/).slice(-6).join('\n');
      job.error = `FFmpeg failed (exit ${code}): ${tailLines}`;
    }
  });

  return job;
}

export async function renderPreviewFrame(params: {
  videoPath: string;
  timeSec: number;
  cues: SubtitleCue[];
  style: SubtitleStyle;
  logo?: LogoConfig;
}): Promise<Buffer> {
  const status = getFfmpegStatus();
  if (!status.ffmpeg) {
    throw new Error('ไม่พบ FFmpeg ในเครื่อง');
  }
  if (!fs.existsSync(params.videoPath)) {
    throw new Error(`ไม่พบไฟล์วิดีโอ: ${params.videoPath}`);
  }

  const sourceMeta = await probeVideo(params.videoPath);
  const jobId = `prev_${crypto.randomBytes(5).toString('hex')}`;
  const jobDir = path.join(JOBS_TMP_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const outJpg = path.join(jobDir, 'frame.jpg');
  const clampedTime = Math.max(0, Math.min(Math.max(0, sourceMeta.durationSec - 0.05), params.timeSec || 0));

  // Shift cues so the frame at clampedTime appears at t=0.05s when using fast input -ss
  const shiftedCues: SubtitleCue[] = params.cues
    .filter((c) => c.endMs >= clampedTime * 1000 - 500 && c.startMs <= clampedTime * 1000 + 500)
    .map((c) => ({
      ...c,
      startMs: Math.max(0, Math.round(c.startMs - clampedTime * 1000 + 50)),
      endMs: Math.max(100, Math.round(c.endMs - clampedTime * 1000 + 50)),
    }));

  const assContent = serializeAss(shiftedCues, params.style, {
    width: sourceMeta.width,
    height: sourceMeta.height,
  });
  fs.writeFileSync(path.join(jobDir, 'sub.ass'), assContent, 'utf8');

  const logo = params.logo;
  const logoFileName = logo?.enabled && logo.fileName ? path.basename(logo.fileName) : '';
  const logoPath = logoFileName ? path.join(LOGOS_DIR, logoFileName) : '';
  const hasLogo = Boolean(logo?.enabled && logoPath && fs.existsSync(logoPath));

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    clampedTime.toFixed(3),
    '-i',
    params.videoPath,
  ];

  if (hasLogo && logo) {
    args.push('-i', logoPath);
    const resScale = (sourceMeta.height || 1080) / 1080;
    const targetW = Math.max(20, Math.min(1200, Math.round((logo.widthPx || 106) * resScale)));
    const alpha = Math.max(0.05, Math.min(1, Number(logo.opacity ?? 0.92))).toFixed(2);
    const mx = Math.max(0, Math.round((logo.marginX ?? 48) * resScale));
    const my = Math.max(0, Math.round((logo.marginY ?? 40) * resScale));

    let xExpr = `${mx}`;
    let yExpr = `${my}`;
    if (logo.position === 'top-right') {
      xExpr = `W-w-${mx}`;
      yExpr = `${my}`;
    } else if (logo.position === 'bottom-right') {
      xExpr = `W-w-${mx}`;
      yExpr = `H-h-${my}`;
    } else if (logo.position === 'bottom-left') {
      xExpr = `${mx}`;
      yExpr = `H-h-${my}`;
    }

    const filterComplex = [
      `[0:v]ass=sub.ass:fontsdir=../../fonts[subbed]`,
      `[1:v]scale=${targetW}:-1:flags=lanczos,format=rgba,colorchannelmixer=aa=${alpha}[wm]`,
      `[subbed][wm]overlay=${xExpr}:${yExpr}:format=auto[outv]`,
    ].join(';');
    args.push('-filter_complex', filterComplex, '-map', '[outv]');
  } else {
    args.push('-vf', 'ass=sub.ass:fontsdir=../../fonts');
  }

  args.push('-vframes', '1', '-q:v', '2', outJpg);

  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(status.ffmpeg!, args, { cwd: jobDir, windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outJpg)) resolve();
        else reject(new Error(`Preview frame failed (${code}): ${stderr}`));
      });
    });
    return fs.readFileSync(outJpg);
  } finally {
    try {
      fs.rmSync(jobDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}
