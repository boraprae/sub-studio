import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  Sparkles,
  Subtitles,
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_LOGO,
  DEFAULT_STYLE,
  LogoConfig,
  SubtitleCue,
  SubtitleStyle,
  SystemStatus,
  VideoState,
  WorkspaceFiles,
} from './types';
import {
  parseRawSrtOrVtt,
  rawCuesToSubtitleCues,
  serializeCuesToSrt,
} from './utils/subtitles';
import { VideoPreview } from './components/VideoPreview';
import { StylePanel } from './components/StylePanel';
import { SubtitleList } from './components/SubtitleList';
import { AiWorkflowModal } from './components/AiWorkflowModal';
import { ExportModal } from './components/ExportModal';

const STORAGE_STYLE_KEY = 'sub_studio_style_v1';
const STORAGE_CUES_KEY = 'sub_studio_cues_v1';
const STORAGE_LOGO_KEY = 'sub_studio_logo_v5';
const STORAGE_VIDEO_PATH_KEY = 'sub_studio_last_video_v1';

export const App: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceFiles | null>(null);
  const [video, setVideo] = useState<VideoState | null>(null);
  const [uploading, setUploading] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);

  const [style, setStyle] = useState<SubtitleStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_STYLE_KEY);
      return saved ? { ...DEFAULT_STYLE, ...JSON.parse(saved) } : DEFAULT_STYLE;
    } catch {
      return DEFAULT_STYLE;
    }
  });

  const [cues, setCues] = useState<SubtitleCue[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUES_KEY);
      return saved ? (JSON.parse(saved) as SubtitleCue[]) : [];
    } catch {
      return [];
    }
  });

  const [logo, setLogo] = useState<LogoConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LOGO_KEY);
      return saved ? { ...DEFAULT_LOGO, ...JSON.parse(saved) } : DEFAULT_LOGO;
    } catch {
      return DEFAULT_LOGO;
    }
  });

  const [showAiModal, setShowAiModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [previewingFrame, setPreviewingFrame] = useState(false);
  const [realFrameUrl, setRealFrameUrl] = useState<string | null>(null);

  const notify = useCallback((text: string, type: 'info' | 'error' | 'success' = 'info') => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STYLE_KEY, JSON.stringify(style));
    } catch {
      // ignore storage quota
    }
  }, [style]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUES_KEY, JSON.stringify(cues));
    } catch {
      // ignore storage quota
    }
  }, [cues]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOGO_KEY, JSON.stringify(logo));
    } catch {
      // ignore storage quota
    }
  }, [logo]);

  const refreshSystemAndWorkspace = useCallback(async () => {
    try {
      const [statusRes, wsRes] = await Promise.all([
        fetch('/api/status'),
        fetch('/api/workspace'),
      ]);
      if (statusRes.ok) setSystemStatus(await statusRes.json());
      if (wsRes.ok) setWorkspace(await wsRes.json());
    } catch {
      notify('เชื่อมต่อเซิร์ฟเวอร์ backend ไม่ได้ กรุณาตรวจสอบว่ารัน npm run dev อยู่', 'error');
    }
  }, [notify]);

  useEffect(() => {
    refreshSystemAndWorkspace();
    // Auto-restore last opened video if it still exists on disk
    try {
      const lastVideoPath = localStorage.getItem(STORAGE_VIDEO_PATH_KEY);
      if (lastVideoPath) {
        fetch('/api/video/local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: lastVideoPath }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.videoPath) setVideo(data as VideoState);
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }
  }, [refreshSystemAndWorkspace]);

  const activeCue = useMemo(() => {
    return cues.find((c) => currentTimeMs >= c.startMs && currentTimeMs <= c.endMs) || null;
  }, [cues, currentTimeMs]);

  const handleSeekTo = useCallback((ms: number) => {
    setCurrentTimeMs(ms);
    if (videoRef.current) {
      videoRef.current.currentTime = ms / 1000;
    }
  }, []);

  const handleUploadVideo = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('video', file);
      const res = await fetch('/api/video/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'อัปโหลดวิดีโอไม่สำเร็จ');
      setVideo(data as VideoState);
      try {
        localStorage.setItem(STORAGE_VIDEO_PATH_KEY, data.videoPath);
      } catch {
        // ignore
      }
      setCurrentTimeMs(0);
      notify(`โหลดวิดีโอ ${data.fileName} (${data.meta.width}×${data.meta.height}) สำเร็จ`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadLocalVideo = async (localPath: string) => {
    setUploading(true);
    try {
      const res = await fetch('/api/video/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: localPath }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เปิดไฟล์วิดีโอไม่สำเร็จ');
      setVideo(data as VideoState);
      try {
        localStorage.setItem(STORAGE_VIDEO_PATH_KEY, data.videoPath);
      } catch {
        // ignore
      }
      setCurrentTimeMs(0);
      notify(`เปิดไฟล์ ${data.fileName} (${data.meta.width}×${data.meta.height}) แบบไม่ก๊อปไฟล์สำเร็จ`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleImportSubtitleFile = async (
    file: File,
    targetTrack: 'auto' | 'source' | 'thai' = 'auto'
  ) => {
    try {
      const text = await file.text();
      const raw = parseRawSrtOrVtt(text);
      if (raw.length === 0) {
        notify('ไม่พบบรรทัดซับไตเติลในไฟล์นี้ (รองรับ .SRT และ .VTT)', 'error');
        return;
      }
      const nextCues = rawCuesToSubtitleCues(raw, targetTrack);
      setCues(nextCues);
      notify(`นำเข้า ${file.name} สำเร็จ (${nextCues.length} บรรทัด)`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleLoadWorkspaceSubtitle = async (subPath: string) => {
    try {
      const res = await fetch('/api/subtitle/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: subPath }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'โหลดไฟล์ซับไม่สำเร็จ');
      const nextCues = rawCuesToSubtitleCues(data.cues, 'auto');
      setCues(nextCues);
      notify(`โหลดซับ ${data.fileName} (${nextCues.length} บรรทัด) สำเร็จ`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const downloadSubtitleFile = async (format: 'srt' | 'ass') => {
    if (cues.length === 0) return;
    try {
      let content = '';
      if (format === 'srt') {
        content = serializeCuesToSrt(cues, style.bilingual ? 'bilingual' : 'thai');
      } else {
        const res = await fetch('/api/subtitle/export-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            format: 'ass',
            cues,
            style,
            resolution: video
              ? { width: video.meta.width, height: video.meta.height }
              : { width: 1920, height: 1080 },
          }),
        });
        content = await res.text();
      }

      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const base = video ? video.fileName.replace(/\.[^.]+$/, '') : 'subtitles';
      a.href = url;
      a.download = `${base}_TH.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`ดาวน์โหลดไฟล์ ${base}_TH.${format} แล้ว`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleUploadLogo = async (file: File) => {
    try {
      const form = new FormData();
      form.append('logo', file);
      const res = await fetch('/api/logo/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'อัปโหลดโลโก้ไม่สำเร็จ');
      setLogo((prev) => ({ ...prev, enabled: true, fileName: data.fileName }));
      await refreshSystemAndWorkspace();
      notify(`อัปโหลดโลโก้ ${data.fileName} สำเร็จ`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleRenderRealFrame = async () => {
    if (!video) return;
    setPreviewingFrame(true);
    try {
      const res = await fetch('/api/preview-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoPath: video.videoPath,
          timeSec: currentTimeMs / 1000,
          cues,
          style,
          logo,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'สร้างภาพตัวอย่างไม่สำเร็จ');
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setRealFrameUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setPreviewingFrame(false);
    }
  };

  const openFolder = async (target: 'workspace' | 'exports') => {
    await fetch('/api/open-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Subtitles size={18} />
          </div>
          <div>
            <div className="brand-title">Sub Studio</div>
            <div className="brand-sub">ทำซับไทย + Export วิดีโอความชัดคงเดิม (Local FFmpeg)</div>
          </div>
        </div>

        <div className="topbar-actions">
          {systemStatus?.ffmpeg.ffmpeg ? (
            <span className="status-pill ok" title={systemStatus.ffmpeg.version || ''}>
              <CheckCircle2 size={13} />
              FFmpeg พร้อม{systemStatus.ffmpeg.nvenc ? ' • GPU NVENC' : ''}
            </span>
          ) : (
            <span className="status-pill warn">
              <AlertTriangle size={13} /> ยังไม่พบ FFmpeg
            </span>
          )}

          <button
            className="btn btn-sm"
            onClick={() => openFolder('workspace')}
            title="เปิดโฟลเดอร์ workspace สำหรับวางไฟล์คลิปและ .SRT"
          >
            <FolderOpen size={14} /> Workspace
          </button>

          <button
            className="btn btn-sm"
            disabled={cues.length === 0}
            onClick={() => downloadSubtitleFile('srt')}
          >
            <Download size={14} /> .SRT
          </button>

          <button
            className="btn btn-sm"
            disabled={cues.length === 0}
            onClick={() => downloadSubtitleFile('ass')}
          >
            <Download size={14} /> .ASS
          </button>

          <button
            className="btn btn-sm btn-ai"
            disabled={cues.length === 0}
            onClick={() => setShowAiModal(true)}
          >
            <Sparkles size={14} /> แปลด้วย AI
          </button>

          <button
            className="btn btn-sm btn-primary"
            disabled={!video || cues.length === 0}
            onClick={() => setShowExportModal(true)}
            title={!video ? 'โหลดวิดีโอก่อน Export' : cues.length === 0 ? 'นำเข้าไฟล์ซับก่อน Export' : 'Export วิดีโอ'}
          >
            <Film size={14} /> Export วิดีโอ
          </button>
        </div>
      </header>

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 18,
            right: 18,
            zIndex: 200,
            maxWidth: 440,
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
          className={`alert-box ${
            toast.type === 'error'
              ? 'alert-error'
              : toast.type === 'success'
                ? 'alert-success'
                : 'alert-info'
          }`}
        >
          {toast.text}
        </div>
      )}

      <main className="workspace-grid">
        <section className="left-pane">
          <VideoPreview
            video={video}
            videoRef={videoRef}
            currentTimeMs={currentTimeMs}
            activeCue={activeCue}
            style={style}
            logo={logo}
            workspace={workspace}
            uploading={uploading}
            previewingFrame={previewingFrame}
            onTimeUpdate={setCurrentTimeMs}
            onUploadVideo={handleUploadVideo}
            onLoadLocalVideo={handleLoadLocalVideo}
            onDropSubtitleFile={(file) => handleImportSubtitleFile(file, 'auto')}
            onRenderRealFrame={handleRenderRealFrame}
          />
          <StylePanel
            style={style}
            fonts={systemStatus?.fonts || []}
            logo={logo}
            logos={systemStatus?.logos || []}
            onChange={setStyle}
            onChangeLogo={setLogo}
            onUploadLogo={handleUploadLogo}
          />
        </section>

        <section className="right-pane">
          <SubtitleList
            cues={cues}
            activeCueId={activeCue?.id || null}
            currentTimeMs={currentTimeMs}
            globalStyle={style}
            fonts={systemStatus?.fonts || []}
            workspace={workspace}
            onChangeCues={setCues}
            onSeekTo={handleSeekTo}
            onImportSubtitleFile={handleImportSubtitleFile}
            onLoadWorkspaceSubtitle={handleLoadWorkspaceSubtitle}
            onOpenAiModal={() => setShowAiModal(true)}
          />
        </section>
      </main>

      {showAiModal && (
        <AiWorkflowModal
          cues={cues}
          onClose={() => setShowAiModal(false)}
          onApplyMergedCues={(merged, summary) => {
            setCues(merged);
            notify(summary, 'success');
          }}
        />
      )}

      {showExportModal && video && (
        <ExportModal
          video={video}
          cues={cues}
          style={style}
          logo={logo}
          systemStatus={systemStatus}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {realFrameUrl && (
        <div
          className="modal-backdrop"
          onClick={() => {
            URL.revokeObjectURL(realFrameUrl);
            setRealFrameUrl(null);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: '92vw', width: 1080 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>ภาพ Export จริง 100% จาก FFmpeg (1 เฟรม)</h2>
              <button
                className="btn btn-sm"
                onClick={() => {
                  URL.revokeObjectURL(realFrameUrl);
                  setRealFrameUrl(null);
                }}
              >
                ปิด
              </button>
            </div>
            <div className="modal-body" style={{ padding: 12, background: '#05070b' }}>
              <img
                src={realFrameUrl}
                alt="FFmpeg Real Export Preview"
                style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8 }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
