import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Film,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LogoConfig, SubtitleCue, SubtitleStyle, VideoState, WorkspaceFiles } from '../types';
import { formatBytes, formatMsShort } from '../utils/subtitles';

interface VideoPreviewProps {
  video: VideoState | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  currentTimeMs: number;
  activeCue: SubtitleCue | null;
  style: SubtitleStyle;
  logo: LogoConfig;
  workspace: WorkspaceFiles | null;
  uploading: boolean;
  previewingFrame: boolean;
  onTimeUpdate: (ms: number) => void;
  onUploadVideo: (file: File) => void;
  onLoadLocalVideo: (localPath: string) => void;
  onDropSubtitleFile: (file: File) => void;
  onRenderRealFrame: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildOutlineShadow(outlinePx: number, outlineColor: string, shadowPx: number): string {
  const shadows: string[] = [];
  if (outlinePx > 0.2) {
    const r = outlinePx;
    const steps = 12;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      const x = (Math.cos(angle) * r).toFixed(2);
      const y = (Math.sin(angle) * r).toFixed(2);
      shadows.push(`${x}px ${y}px 0 ${outlineColor}`);
    }
  }
  if (shadowPx > 0.2) {
    shadows.push(`${shadowPx.toFixed(1)}px ${(shadowPx * 1.1).toFixed(1)}px ${(shadowPx * 1.4).toFixed(1)}px rgba(0,0,0,0.75)`);
  }
  return shadows.join(', ');
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  video,
  videoRef,
  currentTimeMs,
  activeCue,
  style,
  logo,
  workspace,
  uploading,
  previewingFrame,
  onTimeUpdate,
  onUploadVideo,
  onLoadLocalVideo,
  onDropSubtitleFile,
  onRenderRealFrame,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [localPathInput, setLocalPathInput] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [renderHeight, setRenderHeight] = useState(360);

  const nativeHeight = video?.meta.height || 1080;

  useEffect(() => {
    const target = videoRef.current || stageBoxRef.current;
    if (!target) return;
    const updateSize = () => {
      const rect = target.getBoundingClientRect();
      if (rect.height > 40) setRenderHeight(rect.height);
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(target);
    return () => observer.disconnect();
  }, [video, videoRef]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate, videoRef]);

  // Smooth RAF time tracking while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (videoRef.current) {
        onTimeUpdate(Math.round(videoRef.current.currentTime * 1000));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, onTimeUpdate, videoRef]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const seekBy = (deltaSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + deltaSec));
    onTimeUpdate(Math.round(el.currentTime * 1000));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.srt') || lower.endsWith('.vtt')) {
        onDropSubtitleFile(file);
      } else {
        onUploadVideo(file);
      }
    }
  };

  const effectiveStyle = useMemo<SubtitleStyle>(() => {
    if (!activeCue?.styleOverride) return style;
    return { ...style, ...activeCue.styleOverride };
  }, [style, activeCue]);

  const scale = renderHeight / nativeHeight;

  const previewText = useMemo(() => {
    if (activeCue) {
      const thai = activeCue.thaiText.trim();
      const src = activeCue.sourceText.trim();
      return {
        primary: thai || src,
        secondary: effectiveStyle.bilingual && thai && src && thai !== src ? src : '',
      };
    }
    if (!video) {
      return {
        primary: 'ตัวอย่างซับไทย — ปรับฟอนต์ สี ขอบ และตำแหน่งได้เลย',
        secondary: effectiveStyle.bilingual ? 'Sample English reference subtitle line' : '',
      };
    }
    return { primary: '', secondary: '' };
  }, [activeCue, effectiveStyle.bilingual, video]);

  const scaledFontSize = Math.max(11, effectiveStyle.fontSize * scale);
  const scaledSourceSize = Math.max(9, effectiveStyle.fontSize * effectiveStyle.sourceScale * scale);
  const scaledMarginV = Math.max(4, effectiveStyle.marginV * scale);
  const scaledMarginH = Math.max(8, effectiveStyle.marginH * scale);
  const scaledOutline = effectiveStyle.outlineWidth * scale;
  const scaledShadow = effectiveStyle.shadowDepth * scale;

  const logoScale = renderHeight / 1080;

  const logoOverlayStyle: React.CSSProperties | null =
    logo.enabled && logo.fileName
      ? {
          position: 'absolute',
          pointerEvents: 'none',
          width: `${Math.max(16, logo.widthPx * logoScale).toFixed(1)}px`,
          height: 'auto',
          opacity: logo.opacity,
          zIndex: 5,
          top:
            logo.position === 'top-right' || logo.position === 'top-left'
              ? `${Math.max(0, logo.marginY * logoScale).toFixed(1)}px`
              : undefined,
          bottom:
            logo.position === 'bottom-right' || logo.position === 'bottom-left'
              ? `${Math.max(0, logo.marginY * logoScale).toFixed(1)}px`
              : undefined,
          right:
            logo.position === 'top-right' || logo.position === 'bottom-right'
              ? `${Math.max(0, logo.marginX * logoScale).toFixed(1)}px`
              : undefined,
          left:
            logo.position === 'top-left' || logo.position === 'bottom-left'
              ? `${Math.max(0, logo.marginX * logoScale).toFixed(1)}px`
              : undefined,
        }
      : null;

  const overlayAlignClass =
    effectiveStyle.alignment === 'top'
      ? 'align-top'
      : effectiveStyle.alignment === 'middle'
        ? 'align-middle'
        : 'align-bottom';

  const textStyle: React.CSSProperties = {
    fontFamily: `'${effectiveStyle.fontFamily}', 'Kanit', 'Leelawadee UI', sans-serif`,
    fontSize: `${scaledFontSize.toFixed(1)}px`,
    fontWeight: effectiveStyle.bold ? 700 : 400,
    fontStyle: effectiveStyle.italic ? 'italic' : 'normal',
    color: effectiveStyle.primaryColor,
    textShadow: effectiveStyle.boxEnabled ? 'none' : buildOutlineShadow(scaledOutline, effectiveStyle.outlineColor, scaledShadow),
    backgroundColor: effectiveStyle.boxEnabled ? hexToRgba(effectiveStyle.boxColor, effectiveStyle.boxOpacity) : 'transparent',
    padding: effectiveStyle.boxEnabled ? `${(scaledFontSize * 0.2).toFixed(1)}px ${(scaledFontSize * 0.32).toFixed(1)}px` : '0',
    borderRadius: effectiveStyle.boxEnabled ? `${Math.max(3, scaledFontSize * 0.1).toFixed(1)}px` : '0',
  };

  return (
    <div className="video-section">
      <div
        ref={stageBoxRef}
        className={`video-stage ${video ? 'has-video' : ''} ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {video ? (
          <div className="video-inner-box">
            <video
              ref={videoRef}
              key={video.streamUrl}
              src={video.streamUrl}
              className="video-element"
              controls={false}
              muted={isMuted}
              onClick={togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onTimeUpdate={(e) => onTimeUpdate(Math.round(e.currentTarget.currentTime * 1000))}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  const rect = videoRef.current.getBoundingClientRect();
                  if (rect.height > 40) setRenderHeight(rect.height);
                }
              }}
            />

            {logoOverlayStyle && (
              <img
                src={`/logos/${encodeURIComponent(logo.fileName)}?v=2`}
                alt="Watermark logo"
                style={logoOverlayStyle}
              />
            )}

            {(previewText.primary || previewText.secondary) && (
              <div
                className={`subtitle-overlay-layer ${overlayAlignClass}`}
                style={{
                  paddingTop: effectiveStyle.alignment === 'top' ? `${scaledMarginV}px` : 0,
                  paddingBottom: effectiveStyle.alignment === 'bottom' ? `${scaledMarginV}px` : 0,
                  paddingLeft: `${scaledMarginH}px`,
                  paddingRight: `${scaledMarginH}px`,
                }}
              >
                <div className="subtitle-preview-box" style={textStyle}>
                  <div>{previewText.primary}</div>
                  {previewText.secondary && (
                    <div
                      style={{
                        fontSize: `${scaledSourceSize.toFixed(1)}px`,
                        fontWeight: 500,
                        color: effectiveStyle.sourceColor,
                        marginTop: `${Math.max(2, scaledFontSize * 0.08).toFixed(1)}px`,
                      }}
                    >
                      {previewText.secondary}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="video-empty">
              <Film size={32} color="#10b981" />
              <h3>ลากไฟล์วิดีโอ (MP4 / MKV / MOV) หรือ .SRT มาวางที่นี่</h3>
              <p>
                เลือกไฟล์จากเครื่อง หรือวางพาธไฟล์บน Windows ด้านล่างเพื่อเปิดแบบไม่ต้องก๊อปไฟล์ (ไวมากสำหรับไฟล์ใหญ่)
              </p>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  className="btn btn-primary"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} />
                  {uploading ? 'กำลังโหลดวิดีโอ...' : 'เลือกไฟล์วิดีโอ'}
                </button>
              </div>

              <div className="local-path-row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="หรือวางพาธไฟล์ เช่น D:\Videos\suga-vlog.mp4"
                  value={localPathInput}
                  onChange={(e) => setLocalPathInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && localPathInput.trim()) {
                      onLoadLocalVideo(localPathInput.trim());
                    }
                  }}
                />
                <button
                  className="btn"
                  disabled={!localPathInput.trim() || uploading}
                  onClick={() => onLoadLocalVideo(localPathInput.trim())}
                >
                  <FolderOpen size={15} /> เปิดพาธ
                </button>
              </div>

              {workspace && workspace.videos.length > 0 && (
                <div className="workspace-pill-list">
                  {workspace.videos.map((v) => (
                    <button
                      key={v.path}
                      className="btn btn-sm"
                      onClick={() => onLoadLocalVideo(v.path)}
                    >
                      <Film size={13} /> {v.name} ({formatBytes(v.sizeBytes)})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {previewText.primary && (
              <div
                className={`subtitle-overlay-layer ${overlayAlignClass}`}
                style={{
                  paddingTop: effectiveStyle.alignment === 'top' ? `${Math.min(28, scaledMarginV)}px` : 0,
                  paddingBottom: effectiveStyle.alignment === 'bottom' ? `${Math.min(24, scaledMarginV)}px` : 0,
                  paddingLeft: '20px',
                  paddingRight: '20px',
                }}
              >
                <div className="subtitle-preview-box" style={textStyle}>
                  <div>{previewText.primary}</div>
                  {previewText.secondary && (
                    <div
                      style={{
                        fontSize: `${scaledSourceSize.toFixed(1)}px`,
                        fontWeight: 500,
                        color: effectiveStyle.sourceColor,
                        marginTop: '3px',
                      }}
                    >
                      {previewText.secondary}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,.mkv,.mp4,.mov,.webm"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadVideo(file);
            e.target.value = '';
          }}
        />
      </div>

      {video && (
        <>
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(video.meta.durationSec * 1000))}
            value={Math.min(currentTimeMs, Math.round(video.meta.durationSec * 1000))}
            onChange={(e) => {
              const nextMs = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = nextMs / 1000;
              onTimeUpdate(nextMs);
            }}
            style={{ width: '100%', accentColor: '#10b981', cursor: 'pointer' }}
          />

          <div className="transport-bar">
            <div className="transport-left">
              <button className="btn btn-sm btn-primary" onClick={togglePlay} title="เล่น/หยุด">
                {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                {isPlaying ? 'หยุด' : 'เล่น'}
              </button>
              <button className="btn btn-sm" onClick={() => seekBy(-2)} title="ย้อนกลับ 2 วินาที">
                <RotateCcw size={13} /> -2s
              </button>
              <button className="btn btn-sm" onClick={() => seekBy(2)} title="ไปข้างหน้า 2 วินาที">
                <RotateCw size={13} /> +2s
              </button>
              <span className="timecode-badge">
                {formatMsShort(currentTimeMs)} / {formatMsShort(video.meta.durationSec * 1000)}
              </span>
            </div>

            <div className="transport-right">
              <button
                className="btn btn-sm btn-ai"
                disabled={previewingFrame}
                onClick={onRenderRealFrame}
                title="เรนเดอร์ภาพจริง 1 เฟรมจาก FFmpeg (ใช้เวลาไม่ถึง 1 วินาที) เพื่อเช็คขนาดฟอนต์และโลโก้ก่อน Export ทั้งคลิป"
              >
                <Camera size={13} />
                {previewingFrame ? 'กำลังสร้างภาพ...' : 'เช็คภาพ Export จริง'}
              </button>
              <select
                className="select"
                style={{ height: 30, padding: '0 8px', fontSize: 12 }}
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
              <button
                className="btn btn-sm btn-icon"
                onClick={() => setIsMuted((m) => !m)}
                title={isMuted ? 'เปิดเสียง' : 'ปิดเสียง'}
              >
                {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <button
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
                title="เปลี่ยนไฟล์วิดีโอ"
              >
                <Upload size={13} /> เปลี่ยนคลิป
              </button>
            </div>
          </div>

          <div className="meta-strip">
            <span className="meta-chip" title={video.videoPath}>
              <strong>{video.fileName}</strong>
            </span>
            <span className="meta-chip">
              ความชัด: <strong>{video.meta.width}×{video.meta.height}</strong>
            </span>
            <span className="meta-chip">
              <strong>{video.meta.fps} fps</strong>
            </span>
            <span className="meta-chip">
              Codec: <strong>{video.meta.videoCodec.toUpperCase()}</strong>
              {video.meta.audioCodec !== 'none' ? ` / ${video.meta.audioCodec.toUpperCase()}` : ''}
            </span>
            {video.meta.bitrateKbps > 0 && (
              <span className="meta-chip">
                Bitrate: <strong>{(video.meta.bitrateKbps / 1000).toFixed(1)} Mbps</strong>
              </span>
            )}
            <span className="meta-chip">
              ขนาด: <strong>{formatBytes(video.meta.sizeBytes)}</strong>
            </span>
          </div>
        </>
      )}
    </div>
  );
};
