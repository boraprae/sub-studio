import fs from 'node:fs';
import path from 'node:path';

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
  fontSize: number; // In native video pixels (e.g., 54 for 1080p)
  bold: boolean;
  italic?: boolean;
  primaryColor: string; // #RRGGBB
  outlineColor: string; // #RRGGBB
  outlineWidth: number; // Native video pixels
  shadowDepth: number; // Native video pixels
  boxEnabled: boolean;
  boxColor: string; // #RRGGBB
  boxOpacity: number; // 0..1
  alignment: 'bottom' | 'top' | 'middle';
  marginV: number; // Vertical margin in native pixels
  marginH: number; // Left/right margin in native pixels
  bilingual: boolean; // Show English/source below Thai
  sourceScale: number; // e.g., 0.68 of main fontSize
  sourceColor: string; // #RRGGBB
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
  boxOpacity: 0.65,
  alignment: 'bottom',
  marginV: 58,
  marginH: 64,
  bilingual: false,
  sourceScale: 0.68,
  sourceColor: '#E2E8F0',
};

export function parseTimestampToMs(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  let hours = 0;
  let minutes = 0;
  let seconds = 0;

  if (parts.length === 3) {
    hours = parseInt(parts[0], 10) || 0;
    minutes = parseInt(parts[1], 10) || 0;
    seconds = parseFloat(parts[2]) || 0;
  } else if (parts.length === 2) {
    minutes = parseInt(parts[0], 10) || 0;
    seconds = parseFloat(parts[1]) || 0;
  } else {
    seconds = parseFloat(parts[0]) || 0;
  }

  return Math.max(0, Math.round((hours * 3600 + minutes * 60 + seconds) * 1000));
}

export function formatMsToSrt(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function formatMsToAss(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function stripTags(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .trim();
}

export function parseSubtitleText(content: string): Array<{ startMs: number; endMs: number; text: string }> {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const results: Array<{ startMs: number; endMs: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);

    if (lines.length === 0) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE') || lines[0].startsWith('STYLE')) {
      continue;
    }

    const timeLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIndex === -1) continue;

    const timeLine = lines[timeLineIndex];
    const [startRaw, endAndSettings] = timeLine.split('-->');
    if (!startRaw || !endAndSettings) continue;

    const endRaw = endAndSettings.trim().split(/\s+/)[0];
    const startMs = parseTimestampToMs(startRaw);
    const endMs = parseTimestampToMs(endRaw);
    const textLines = lines.slice(timeLineIndex + 1).map(stripTags).filter(Boolean);

    if (textLines.length === 0) continue;
    results.push({
      startMs,
      endMs: Math.max(endMs, startMs + 200),
      text: textLines.join('\n'),
    });
  }

  return results;
}

export function getDisplayText(cue: SubtitleCue, useSourceFallback = true): string {
  const th = cue.thaiText.trim();
  if (th) return th;
  return useSourceFallback ? cue.sourceText.trim() : '';
}

export function serializeSrt(cues: SubtitleCue[], mode: 'thai' | 'bilingual' | 'source' = 'thai'): string {
  const blocks: string[] = [];
  let index = 1;

  for (const cue of cues) {
    let text = '';
    if (mode === 'source') {
      text = cue.sourceText.trim();
    } else if (mode === 'bilingual') {
      const th = cue.thaiText.trim();
      const src = cue.sourceText.trim();
      text = th && src && th !== src ? `${th}\n${src}` : th || src;
    } else {
      text = getDisplayText(cue, true);
    }

    if (!text) continue;
    blocks.push(`${index}\n${formatMsToSrt(cue.startMs)} --> ${formatMsToSrt(cue.endMs)}\n${text}`);
    index += 1;
  }

  return blocks.join('\n\n') + '\n';
}

/**
 * Convert CSS #RRGGBB and opacity (0..1) into ASS color &HAABBGGRR.
 * Note: ASS alpha is inverted (00 = fully opaque, FF = fully transparent).
 */
export function cssToAssColor(hex: string, opacity = 1): string {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);

  const r = full.slice(0, 2).toUpperCase();
  const g = full.slice(2, 4).toUpperCase();
  const b = full.slice(4, 6).toUpperCase();
  const alphaByte = Math.max(0, Math.min(255, Math.round((1 - Math.max(0, Math.min(1, opacity))) * 255)));
  const aa = alphaByte.toString(16).padStart(2, '0').toUpperCase();
  return `&H${aa}${b}${g}${r}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

const fontRatioCache = new Map<string, number>();

const BUNDLED_FONT_FILES: Record<string, string> = {
  'ibm plex sans thai looped': 'IBMPlexSansThaiLooped-Bold.ttf',
  sarabun: 'Sarabun-Bold.ttf',
  maitree: 'Maitree-Bold.ttf',
  taviraj: 'Taviraj-Bold.ttf',
  itim: 'Itim-Regular.ttf',
  sriracha: 'Sriracha-Regular.ttf',
  kanit: 'Kanit-Bold.ttf',
  prompt: 'Prompt-Bold.ttf',
  'noto sans thai': 'NotoSansThai-Bold.ttf',
};

const SYSTEM_FONT_FALLBACK_RATIO: Record<string, number> = {
  'leelawadee ui': 1.33,
  tahoma: 1.21,
};

function readTtfWinRatio(ttfPath: string): number | null {
  try {
    if (!fs.existsSync(ttfPath)) return null;
    const buf = fs.readFileSync(ttfPath);
    if (buf.length < 24) return null;
    const numTables = buf.readUInt16BE(4);
    let headOff = -1;
    let os2Off = -1;
    for (let i = 0; i < numTables; i += 1) {
      const off = 12 + i * 16;
      if (off + 16 > buf.length) break;
      const tag = buf.toString('ascii', off, off + 4);
      if (tag === 'head') headOff = buf.readUInt32BE(off + 8);
      else if (tag === 'OS/2') os2Off = buf.readUInt32BE(off + 8);
    }
    if (headOff < 0 || os2Off < 0) return null;
    const upm = buf.readUInt16BE(headOff + 18);
    const winAsc = buf.readUInt16BE(os2Off + 74);
    const winDesc = buf.readUInt16BE(os2Off + 76);
    if (upm > 0 && winAsc + winDesc > 0) {
      return (winAsc + winDesc) / upm;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * libass / VSFilter interprets ASS Fontsize using Windows OS/2 (usWinAscent + usWinDescent)
 * rather than CSS's EM-square height. Thai fonts have tall ascenders/descenders for tone marks
 * (ratio ~1.20 to 1.85), so multiplying CSS px by winRatio makes Hard-Sub match CSS preview 1:1.
 */
export function getAssFontSizeMultiplier(fontFamily: string): number {
  const key = fontFamily.trim().toLowerCase();
  const cached = fontRatioCache.get(key);
  if (cached !== undefined) return cached;

  let ratio: number | null = null;
  const bundledFile = BUNDLED_FONT_FILES[key];
  if (bundledFile) {
    ratio = readTtfWinRatio(path.resolve(process.cwd(), 'fonts', bundledFile));
  } else if (process.platform === 'win32') {
    if (key === 'leelawadee ui') ratio = readTtfWinRatio('C:\\Windows\\Fonts\\LeelawUI.ttf');
    else if (key === 'tahoma') ratio = readTtfWinRatio('C:\\Windows\\Fonts\\tahoma.ttf');
  }

  const finalRatio = ratio ?? SYSTEM_FONT_FALLBACK_RATIO[key] ?? 1.35;
  fontRatioCache.set(key, finalRatio);
  return finalRatio;
}

function buildAssStyleLine(name: string, style: SubtitleStyle): string {
  const alignmentNum = style.alignment === 'top' ? 8 : style.alignment === 'middle' ? 5 : 2;
  const primaryAss = cssToAssColor(style.primaryColor, 1);
  const secondaryAss = primaryAss;

  // BorderStyle 1 = Outline + Shadow; BorderStyle 3 = Opaque/translucent box behind text
  const borderStyle = style.boxEnabled ? 3 : 1;
  const outlineAss = style.boxEnabled
    ? cssToAssColor(style.boxColor, style.boxOpacity)
    : cssToAssColor(style.outlineColor, 1);
  const backAss = style.boxEnabled
    ? cssToAssColor(style.boxColor, style.boxOpacity)
    : cssToAssColor('#000000', 0.6);

  const assFontSize = Math.round(style.fontSize * getAssFontSizeMultiplier(style.fontFamily));
  const outlineWidth = style.boxEnabled
    ? Math.max(4, Math.round(style.fontSize * 0.08))
    : Number(style.outlineWidth.toFixed(1));
  const shadowDepth = style.boxEnabled ? 0 : Number(style.shadowDepth.toFixed(1));
  const boldFlag = style.bold ? -1 : 0;
  const italicFlag = style.italic ? -1 : 0;

  return `Style: ${name},${style.fontFamily},${assFontSize},${primaryAss},${secondaryAss},${outlineAss},${backAss},${boldFlag},${italicFlag},0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadowDepth},${alignmentNum},${Math.round(style.marginH)},${Math.round(style.marginH)},${Math.round(style.marginV)},1`;
}

function hasEffectiveOverride(override?: CueStyleOverride): boolean {
  if (!override) return false;
  return Object.values(override).some((v) => v !== undefined);
}

export function serializeAss(
  cues: SubtitleCue[],
  styleInput: Partial<SubtitleStyle>,
  resolution: { width: number; height: number }
): string {
  const baseStyle: SubtitleStyle = { ...DEFAULT_STYLE, ...styleInput };
  const width = Math.max(320, Math.round(resolution.width || 1920));
  const height = Math.max(240, Math.round(resolution.height || 1080));

  const styleLines: string[] = [buildAssStyleLine('Default', baseStyle)];
  const customStyleMap = new Map<string, string>();
  let customCounter = 0;

  const events: string[] = [];

  for (const cue of cues) {
    const start = formatMsToAss(cue.startMs);
    const end = formatMsToAss(cue.endMs);
    const thai = cue.thaiText.trim();
    const src = cue.sourceText.trim();

    let styleName = 'Default';
    let effectiveStyle = baseStyle;

    if (hasEffectiveOverride(cue.styleOverride)) {
      effectiveStyle = { ...baseStyle, ...cue.styleOverride };
      const key = JSON.stringify({
        fontFamily: effectiveStyle.fontFamily,
        fontSize: effectiveStyle.fontSize,
        bold: effectiveStyle.bold,
        italic: Boolean(effectiveStyle.italic),
        primaryColor: effectiveStyle.primaryColor,
        outlineColor: effectiveStyle.outlineColor,
        outlineWidth: effectiveStyle.outlineWidth,
        shadowDepth: effectiveStyle.shadowDepth,
        boxEnabled: effectiveStyle.boxEnabled,
        boxColor: effectiveStyle.boxColor,
        boxOpacity: effectiveStyle.boxOpacity,
        alignment: effectiveStyle.alignment,
        marginV: effectiveStyle.marginV,
        marginH: effectiveStyle.marginH,
      });
      const existing = customStyleMap.get(key);
      if (existing) {
        styleName = existing;
      } else {
        customCounter += 1;
        styleName = `CueStyle_${customCounter}`;
        customStyleMap.set(key, styleName);
        styleLines.push(buildAssStyleLine(styleName, effectiveStyle));
      }
    }

    const sourceFontSize = Math.max(
      18,
      Math.round(
        effectiveStyle.fontSize *
          (effectiveStyle.sourceScale || 0.68) *
          getAssFontSizeMultiplier(effectiveStyle.fontFamily)
      )
    );

    if (baseStyle.bilingual && thai && src && thai !== src) {
      const sourceColorInline = cssToAssColor(effectiveStyle.sourceColor || '#E2E8F0', 1).replace(/^&H[0-9A-F]{2}/, '&H');
      const combined = `${escapeAssText(thai)}\\N{\\fs${sourceFontSize}\\b0\\i0\\1c${sourceColorInline}&}${escapeAssText(src)}`;
      events.push(`Dialogue: 0,${start},${end},${styleName},,0,0,0,,${combined}`);
    } else {
      const text = thai || src;
      if (!text) continue;
      events.push(`Dialogue: 0,${start},${end},${styleName},,0,0,0,,${escapeAssText(text)}`);
    }
  }

  const header = [
    '[Script Info]',
    '; Generated by Sub Studio (Local Thai Subtitle Exporter)',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styleLines,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  return [...header, ...events, ''].join('\r\n');
}
