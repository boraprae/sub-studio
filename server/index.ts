import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import {
  EXPORTS_DIR,
  FONTS_DIR,
  LOGOS_DIR,
  UPLOADS_DIR,
  WORKSPACE_DIR,
  getAvailableFonts,
  getAvailableLogos,
  getExportJob,
  getFfmpegStatus,
  listExportJobs,
  probeVideo,
  renderPreviewFrame,
  startExportJob,
  ExportRequest,
} from './ffmpeg.js';
import { DEFAULT_STYLE, parseSubtitleText, serializeAss, serializeSrt, SubtitleCue, SubtitleStyle } from './subtitles.js';

const app = express();
const PORT = Number(process.env.PORT || 4321);
const HOST = '127.0.0.1';

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Static bundled Thai fonts & logos (for exact WYSIWYG preview matching FFmpeg)
app.use('/fonts', express.static(FONTS_DIR));
app.use('/logos', express.static(LOGOS_DIR));
app.use('/exports', express.static(EXPORTS_DIR));

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.webm', '.avi', '.m4v', '.ts']);
const SUB_EXTS = new Set(['.srt', '.vtt', '.ass']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    // Handle UTF-8 filenames safely
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const safe = decoded.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    cb(null, `${Date.now()}_${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 * 1024 }, // up to 20GB local files
});

const logoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, LOGOS_DIR),
  filename: (_req, file, cb) => {
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const safe = decoded.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    cb(null, safe);
  },
});

const uploadLogo = multer({
  storage: logoStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
});

function getVideoMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mkv':
      return 'video/x-matroska';
    default:
      return 'application/octet-stream';
  }
}

function assertValidLocalPath(filePath: string, allowedExts: Set<string>): string {
  const resolved = path.resolve(filePath.trim().replace(/^"(.*)"$/, '$1'));
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`ไม่พบไฟล์ที่ระบุ: ${resolved}`);
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!allowedExts.has(ext)) {
    throw new Error(`นามสกุลไฟล์ไม่รองรับ (${ext})`);
  }
  return resolved;
}

// System status: FFmpeg, GPU NVENC, bundled fonts, logos, directories
app.get('/api/status', (_req, res) => {
  const ffmpeg = getFfmpegStatus();
  const fonts = getAvailableFonts();
  const logos = getAvailableLogos();
  res.json({
    ffmpeg,
    fonts,
    logos,
    dirs: {
      workspace: WORKSPACE_DIR,
      exports: EXPORTS_DIR,
      fonts: FONTS_DIR,
      logos: LOGOS_DIR,
    },
  });
});

// Upload a PNG/WebP logo into logos/
app.post('/api/logo/upload', uploadLogo.single('logo'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'ไม่พบไฟล์โลโก้ที่อัปโหลด' });
      return;
    }
    res.json({
      fileName: req.file.filename,
      url: `/logos/${encodeURIComponent(req.file.filename)}`,
      logos: getAvailableLogos(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// List video & subtitle files inside i:\ai-learning\sub-studio\workspace
app.get('/api/workspace', (_req, res) => {
  try {
    const entries = fs.readdirSync(WORKSPACE_DIR, { withFileTypes: true });
    const videos: Array<{ name: string; path: string; sizeBytes: number }> = [];
    const subtitles: Array<{ name: string; path: string; sizeBytes: number }> = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(WORKSPACE_DIR, entry.name);
      const ext = path.extname(entry.name).toLowerCase();
      const sizeBytes = fs.statSync(fullPath).size;
      if (VIDEO_EXTS.has(ext)) videos.push({ name: entry.name, path: fullPath, sizeBytes });
      else if (SUB_EXTS.has(ext)) subtitles.push({ name: entry.name, path: fullPath, sizeBytes });
    }

    res.json({ workspaceDir: WORKSPACE_DIR, videos, subtitles });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Upload a video file via browser drag-and-drop / file picker
app.post('/api/video/upload', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'ไม่พบไฟล์วิดีโอที่อัปโหลด' });
      return;
    }
    const meta = await probeVideo(req.file.path);
    const decodedName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    res.json({
      fileName: decodedName,
      videoPath: req.file.path,
      streamUrl: `/api/video/stream?path=${encodeURIComponent(req.file.path)}`,
      meta,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Load a video directly from a local Windows path (zero copy, instant!)
app.post('/api/video/local', async (req, res) => {
  try {
    const rawPath = String(req.body?.path || '');
    const resolved = assertValidLocalPath(rawPath, VIDEO_EXTS);
    const meta = await probeVideo(resolved);
    res.json({
      fileName: path.basename(resolved),
      videoPath: resolved,
      streamUrl: `/api/video/stream?path=${encodeURIComponent(resolved)}`,
      meta,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Range-enabled local video streaming for smooth seeking
app.get('/api/video/stream', (req, res) => {
  try {
    const rawPath = String(req.query.path || '');
    const resolved = assertValidLocalPath(rawPath, VIDEO_EXTS);
    const stat = fs.statSync(resolved);
    const fileSize = stat.size;
    const range = req.headers.range;
    const mime = getVideoMimeType(resolved);

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 8 * 1024 * 1024, fileSize - 1);
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime,
      });
      fs.createReadStream(resolved, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(resolved).pipe(res);
    }
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

// Read local subtitle file from workspace/local path
app.post('/api/subtitle/local', (req, res) => {
  try {
    const rawPath = String(req.body?.path || '');
    const resolved = assertValidLocalPath(rawPath, SUB_EXTS);
    const content = fs.readFileSync(resolved, 'utf8');
    const cues = parseSubtitleText(content);
    res.json({
      fileName: path.basename(resolved),
      path: resolved,
      rawContent: content,
      cues,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Generate downloadable SRT or ASS content
app.post('/api/subtitle/export-text', (req, res) => {
  try {
    const format = String(req.body?.format || 'srt');
    const cues = (req.body?.cues || []) as SubtitleCue[];
    const style = { ...DEFAULT_STYLE, ...(req.body?.style || {}) } as SubtitleStyle;
    const resolution = req.body?.resolution || { width: 1920, height: 1080 };

    if (format === 'ass') {
      const content = serializeAss(cues, style, resolution);
      res.type('text/plain; charset=utf-8').send(content);
    } else {
      const mode = req.body?.mode === 'bilingual' ? 'bilingual' : req.body?.mode === 'source' ? 'source' : 'thai';
      const content = serializeSrt(cues, mode);
      res.type('text/plain; charset=utf-8').send(content);
    }
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Render a single exact FFmpeg Hard-Sub + Logo frame at the given timestamp (<0.5s)
app.post('/api/preview-frame', async (req, res) => {
  try {
    const rawPath = String(req.body?.videoPath || '');
    const resolved = assertValidLocalPath(rawPath, VIDEO_EXTS);
    const timeSec = Number(req.body?.timeSec || 0);
    const cues = Array.isArray(req.body?.cues) ? req.body.cues : [];
    const style = { ...DEFAULT_STYLE, ...(req.body?.style || {}) } as SubtitleStyle;
    const logo = req.body?.logo;

    const jpgBuffer = await renderPreviewFrame({
      videoPath: resolved,
      timeSec,
      cues,
      style,
      logo,
    });
    res.type('image/jpeg').send(jpgBuffer);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Start FFmpeg video export job
app.post('/api/export', async (req, res) => {
  try {
    const body = req.body as Partial<ExportRequest>;
    if (!body.videoPath) {
      res.status(400).json({ error: 'กรุณาเลือกไฟล์วิดีโอก่อน Export' });
      return;
    }
    const resolved = assertValidLocalPath(body.videoPath, VIDEO_EXTS);
    const cues = Array.isArray(body.cues) ? body.cues : [];
    if (cues.length === 0) {
      res.status(400).json({ error: 'ยังไม่มีข้อความซับไตเติลสำหรับ Export' });
      return;
    }

    const job = await startExportJob({
      videoPath: resolved,
      outputBaseName: body.outputBaseName || path.parse(resolved).name,
      mode: body.mode || 'hard-mp4',
      quality: body.quality || 'visually-lossless',
      encoder: body.encoder || 'cpu',
      cues,
      style: { ...DEFAULT_STYLE, ...(body.style || {}) },
      logo: body.logo,
    });

    res.json(job);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/export/:id', (req, res) => {
  const job = getExportJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'ไม่พบงาน Export นี้' });
    return;
  }
  res.json(job);
});

app.get('/api/exports', (_req, res) => {
  res.json({ jobs: listExportJobs(), exportsDir: EXPORTS_DIR });
});

// Open exports or workspace folder in Windows Explorer
app.post('/api/open-folder', (req, res) => {
  const target = req.body?.target === 'workspace' ? WORKSPACE_DIR : EXPORTS_DIR;
  if (process.platform === 'win32') {
    execFile('explorer.exe', [target], () => {
      // explorer exits asynchronously
    });
  }
  res.json({ ok: true, path: target });
});

// Serve built frontend in production mode
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  const status = getFfmpegStatus();
  console.log(`\n🎬 Sub Studio server running at http://${HOST}:${PORT}`);
  console.log(`   FFmpeg : ${status.ffmpeg ? `${status.version}` : 'NOT FOUND'}`);
  console.log(`   NVENC  : ${status.nvenc ? 'Available (GPU Accelerated)' : 'CPU libx264'}`);
  console.log(`   Workspace: ${WORKSPACE_DIR}`);
  console.log(`   Exports  : ${EXPORTS_DIR}\n`);
});
