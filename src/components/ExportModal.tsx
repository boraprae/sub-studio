import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  EncoderPreference,
  ExportJob,
  ExportMode,
  HardSubQuality,
  LogoConfig,
  SubtitleCue,
  SubtitleStyle,
  SystemStatus,
  VideoState,
} from '../types';
import { formatBytes } from '../utils/subtitles';

interface ExportModalProps {
  video: VideoState;
  cues: SubtitleCue[];
  style: SubtitleStyle;
  logo: LogoConfig;
  systemStatus: SystemStatus | null;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  video,
  cues,
  style,
  logo,
  systemStatus,
  onClose,
}) => {
  const nvencAvailable = Boolean(systemStatus?.ffmpeg.nvenc);
  const [mode, setMode] = useState<ExportMode>('hard-mp4');
  const [quality, setQuality] = useState<HardSubQuality>('visually-lossless');
  const [encoder, setEncoder] = useState<EncoderPreference>(nvencAvailable ? 'nvenc' : 'cpu');
  const [outputName, setOutputName] = useState(() =>
    video.fileName.replace(/\.[^.]+$/, '')
  );
  const [job, setJob] = useState<ExportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!job || job.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/export/${job.id}`);
        if (!res.ok) return;
        const updated = (await res.json()) as ExportJob;
        setJob(updated);
      } catch {
        // ignore transient poll error
      }
    }, 500);
    return () => clearInterval(timer);
  }, [job]);

  const startExport = async () => {
    setError(null);
    setStarting(true);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoPath: video.videoPath,
          outputBaseName: outputName,
          mode,
          quality,
          encoder,
          cues,
          style,
          logo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'ไม่สามารถเริ่ม Export ได้');
      }
      setJob(data as ExportJob);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const openExportsFolder = async () => {
    await fetch('/api/open-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'exports' }),
    });
  };

  const isRunning = job?.status === 'running';
  const isDone = job?.status === 'done';

  return (
    <div className="modal-backdrop" onClick={isRunning ? undefined : onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Film size={18} color="#10b981" />
            Export วิดีโอพร้อมซับไทย (ความชัดคงเดิม)
          </h2>
          {!isRunning && (
            <button className="btn btn-sm btn-icon" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="field">
            <span className="field-label">ชื่อไฟล์ปลายทาง</span>
            <input
              className="input"
              value={outputName}
              disabled={isRunning}
              onChange={(e) => setOutputName(e.target.value)}
            />
          </div>

          <div className="field">
            <span className="field-label">เลือกรูปแบบการฝังซับ</span>
            <div className="mode-grid">
              <button
                className={`mode-option ${mode === 'hard-mp4' ? 'selected' : ''}`}
                disabled={isRunning}
                onClick={() => setMode('hard-mp4')}
              >
                <span className="mode-badge">ลงโซเชียล / เห็นซับทันที</span>
                <strong>Hard Sub (.MP4)</strong>
                <span style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
                  ฝังซับไทยพร้อมฟอนต์/สี/ตำแหน่งลงภาพถาวร ที่ความชัด Visually Lossless
                </span>
              </button>

              <button
                className={`mode-option ${mode === 'soft-mkv' ? 'selected' : ''}`}
                disabled={isRunning}
                onClick={() => setMode('soft-mkv')}
              >
                <span className="mode-badge">ชัด 100% เดิม + ฟอนต์ไทย</span>
                <strong>Soft Sub (.MKV)</strong>
                <span style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
                  ไม่แปลงภาพ (-c:v copy) เสร็จในไม่กี่วิ แนบฟอนต์ไทยในไฟล์ เปิด/ปิดซับได้
                </span>
              </button>

              <button
                className={`mode-option ${mode === 'soft-mp4' ? 'selected' : ''}`}
                disabled={isRunning}
                onClick={() => setMode('soft-mp4')}
              >
                <span className="mode-badge">ชัด 100% เดิม ทุกระบบ</span>
                <strong>Soft Sub (.MP4)</strong>
                <span style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
                  ไม่แปลงภาพ (-c:v copy) ฝังแทร็กซับภาษาไทยมาตรฐาน เปิดดูได้ทั้งมือถือและคอม
                </span>
              </button>
            </div>
          </div>

          {mode === 'hard-mp4' && (
            <div className="controls-grid">
              <div className="field">
                <span className="field-label">ระดับความคมชัดภาพ</span>
                <select
                  className="select"
                  disabled={isRunning}
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as HardSubQuality)}
                >
                  <option value="visually-lossless">
                    Visually Lossless (CRF 16 — คมชัดแทบแยกไม่ออกจากต้นฉบับ)
                  </option>
                  <option value="high">
                    High Quality (CRF 18 — คมชัดมาก ขนาดไฟล์กำลังดี)
                  </option>
                  <option value="balanced">
                    Balanced (CRF 21 — ขนาดไฟล์เล็กลง เหมาะส่งแชท)
                  </option>
                </select>
              </div>

              <div className="field">
                <span className="field-label">ตัวประมวลผล (Encoder)</span>
                <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <button
                    className={encoder === 'nvenc' ? 'active' : ''}
                    disabled={!nvencAvailable || isRunning}
                    onClick={() => setEncoder('nvenc')}
                    title={nvencAvailable ? 'เร่งความเร็วด้วยการ์ดจอ NVIDIA' : 'ไม่พบ NVENC'}
                  >
                    <Zap size={12} style={{ verticalAlign: -2 }} /> GPU NVENC
                  </button>
                  <button
                    className={encoder === 'cpu' ? 'active' : ''}
                    disabled={isRunning}
                    onClick={() => setEncoder('cpu')}
                  >
                    <Cpu size={12} style={{ verticalAlign: -2 }} /> CPU x264
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="alert-box alert-info">
            <Sparkles size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            {logo.enabled && mode === 'hard-mp4'
              ? `จะฝังซับไทย + โลโก้ "${logo.fileName}" ตลอดทั้งคลิปในรอบเดียว (ไม่ลดความชัดซ้ำซ้อน) พร้อมเซฟ .SRT และ .ASS ไว้ใน exports/ ให้ด้วยครับ`
              : logo.enabled && mode !== 'hard-mp4'
                ? 'หมายเหตุ: โหมด Soft Sub จะไม่แปลงภาพใหม่ จึงไม่ได้ฝังโลโก้ลงในวิดีโอ — หากต้องการแปะโลโก้ตลอดคลิป กรุณาเลือกโหมด Hard Sub (.MP4) ครับ'
                : 'ระบบจะบันทึกไฟล์ซับแยก .SRT และ .ASS ไว้คู่กันในโฟลเดอร์ exports/ ให้อัตโนมัติด้วย เผื่อเอาไปอัปโหลด YouTube หรือปรับต่อใน Aegisub ครับ'}
          </div>

          {error && <div className="alert-box alert-error">{error}</div>}

          {job && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>
                  {job.status === 'running'
                    ? `กำลังประมวลผลด้วย FFmpeg... ${job.speed ? `(${job.speed})` : ''}`
                    : job.status === 'done'
                      ? 'Export สำเร็จเรียบร้อย!'
                      : 'เกิดข้อผิดพลาดระหว่าง Export'}
                </span>
                <strong>{job.progress}%</strong>
              </div>

              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${job.progress}%` }} />
              </div>

              {job.error && <div className="alert-box alert-error">{job.error}</div>}

              {isDone && (
                <>
                  <div className="alert-box alert-success">
                    <CheckCircle2 size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                    บันทึกไฟล์ที่: <code>{job.outputPath}</code>
                  </div>

                  {job.sourceMeta && job.outputMeta && (
                    <div className="compare-box">
                      <div>
                        <div style={{ color: '#94a3b8', marginBottom: 4 }}>วิดีโอต้นฉบับ (Source)</div>
                        <div>ความชัด: <strong>{job.sourceMeta.width}×{job.sourceMeta.height}</strong> ({job.sourceMeta.fps} fps)</div>
                        <div>Codec: <strong>{job.sourceMeta.videoCodec.toUpperCase()}</strong> / {job.sourceMeta.audioCodec.toUpperCase()}</div>
                        <div>ขนาดไฟล์: <strong>{formatBytes(job.sourceMeta.sizeBytes)}</strong></div>
                      </div>
                      <div>
                        <div style={{ color: '#6ee7b7', marginBottom: 4 }}>ไฟล์ที่ Export แล้ว (Output)</div>
                        <div>ความชัด: <strong>{job.outputMeta.width}×{job.outputMeta.height}</strong> ({job.outputMeta.fps} fps)</div>
                        <div>Codec: <strong>{job.outputMeta.videoCodec.toUpperCase()}</strong> / {job.outputMeta.audioCodec.toUpperCase()}</div>
                        <div>ขนาดไฟล์: <strong>{formatBytes(job.outputMeta.sizeBytes)}</strong></div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          {!isRunning && (
            <button className="btn" onClick={onClose}>
              ปิด
            </button>
          )}

          {isDone && job && (
            <>
              <button className="btn" onClick={openExportsFolder}>
                <FolderOpen size={15} /> เปิดโฟลเดอร์ exports
              </button>
              <a
                className="btn btn-primary"
                href={`/exports/${encodeURIComponent(job.outputFileName)}`}
                download={job.outputFileName}
                style={{ textDecoration: 'none' }}
              >
                <Download size={15} /> ดาวน์โหลดไฟล์
              </a>
            </>
          )}

          {!isDone && (
            <button
              className="btn btn-primary"
              disabled={starting || isRunning || !systemStatus?.ffmpeg.ffmpeg}
              onClick={startExport}
            >
              <Film size={15} />
              {isRunning ? `กำลัง Export (${job?.progress || 0}%)...` : 'เริ่ม Export วิดีโอ'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
