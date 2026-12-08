export interface CueStyleOverride {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  primaryColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  boxEnabled?: boolean;
  boxColor?: string;
  boxOpacity?: number;
  alignment?: 'bottom' | 'top' | 'middle';
  marginV?: number;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  sourceText: string;
  thaiText: string;
  styleOverride?: CueStyleOverride;
}

export interface SubtitleStyle {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic?: boolean;
  primaryColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadowDepth: number;
  boxEnabled: boolean;
  boxColor: string;
  boxOpacity: number;
  alignment: 'bottom' | 'top' | 'middle';
  marginV: number;
  marginH: number;
  bilingual: boolean;
  sourceScale: number;
  sourceColor: string;
}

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

export interface VideoState {
  fileName: string;
  videoPath: string;
  streamUrl: string;
  meta: VideoMetadata;
}

export interface FontOption {
  family: string;
  label: string;
  category: 'looped' | 'modern' | 'system';
  fileName: string;
  filePath: string;
  isBundled: boolean;
}

export interface LogoOption {
  fileName: string;
  url: string;
  sizeBytes: number;
}

export interface LogoConfig {
  enabled: boolean;
  fileName: string;
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  widthPx: number;
  opacity: number;
  marginX: number;
  marginY: number;
}

export const DEFAULT_LOGO: LogoConfig = {
  enabled: true,
  fileName: 'kd-thaisub-logo.png',
  position: 'top-left',
  widthPx: 106,
  opacity: 0.92,
  marginX: 48,
  marginY: 40,
};

export interface SystemStatus {
  ffmpeg: {
    ffmpeg: string | null;
    ffprobe: string | null;
    version: string | null;
    nvenc: boolean;
  };
  fonts: FontOption[];
  logos: LogoOption[];
  dirs: {
    workspace: string;
    exports: string;
    fonts: string;
    logos?: string;
  };
}

export interface WorkspaceFiles {
  workspaceDir: string;
  videos: Array<{ name: string; path: string; sizeBytes: number }>;
  subtitles: Array<{ name: string; path: string; sizeBytes: number }>;
}

export type ExportMode = 'soft-mkv' | 'soft-mp4' | 'hard-mp4';
export type HardSubQuality = 'visually-lossless' | 'high' | 'balanced';
export type EncoderPreference = 'cpu' | 'nvenc';

export interface ExportJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  mode: ExportMode;
  progress: number;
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

export const DEFAULT_STYLE: SubtitleStyle = {
  fontFamily: 'Kanit',
  fontSize: 54,
  bold: true,
  primaryColor: '#FFFFFF',
  outlineColor: '#0B0E14',
  outlineWidth: 3.5,
  shadowDepth: 2,
  boxEnabled: false,
  boxColor: '#000000',
  boxOpacity: 0.72,
  alignment: 'bottom',
  marginV: 58,
  marginH: 64,
  bilingual: false,
  sourceScale: 0.68,
  sourceColor: '#E2E8F0',
};

export interface StylePreset {
  id: string;
  name: string;
  desc: string;
  patch: Partial<SubtitleStyle>;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'vlog-clean',
    name: 'Vlog คมชัด',
    desc: 'ขาว ขอบดำเข้ม อ่านง่าย',
    patch: {
      fontFamily: 'Kanit',
      fontSize: 54,
      bold: true,
      primaryColor: '#FFFFFF',
      outlineColor: '#0B0E14',
      outlineWidth: 3.5,
      shadowDepth: 2,
      boxEnabled: false,
      alignment: 'bottom',
      marginV: 56,
    },
  },
  {
    id: 'fansub-gold',
    name: 'Fansub เหลืองอุ่น',
    desc: 'สไตล์ซับไทยวาไรตี้/ไอดอล',
    patch: {
      fontFamily: 'Prompt',
      fontSize: 54,
      bold: true,
      primaryColor: '#FDE047',
      outlineColor: '#111827',
      outlineWidth: 4,
      shadowDepth: 2,
      boxEnabled: false,
      alignment: 'bottom',
      marginV: 60,
    },
  },
  {
    id: 'caption-cover',
    name: 'กล่องทึบทับซับเดิม',
    desc: 'มีพื้นหลังดำ อ่านชัดแม้พื้นหลังรก',
    patch: {
      fontFamily: 'Kanit',
      fontSize: 50,
      bold: true,
      primaryColor: '#FFFFFF',
      boxEnabled: true,
      boxColor: '#090D16',
      boxOpacity: 0.78,
      alignment: 'bottom',
      marginV: 48,
    },
  },
  {
    id: 'top-dodge',
    name: 'วางด้านบน',
    desc: 'หลบซับเกาหลี/อังกฤษด้านล่างคลิป',
    patch: {
      fontFamily: 'Kanit',
      fontSize: 50,
      bold: true,
      primaryColor: '#FFFFFF',
      outlineColor: '#0B0E14',
      outlineWidth: 3.5,
      shadowDepth: 2,
      boxEnabled: false,
      alignment: 'top',
      marginV: 46,
    },
  },
];
