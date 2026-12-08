import { SubtitleCue } from '../types';

export function createCueId(): string {
  return `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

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

export function formatMsShort(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const tenths = Math.floor((clamped % 1000) / 100);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .trim();
}

export function parseRawSrtOrVtt(content: string): Array<{ startMs: number; endMs: number; text: string }> {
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
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const [startRaw, endRest] = lines[arrowIdx].split('-->');
    if (!startRaw || !endRest) continue;
    const endRaw = endRest.trim().split(/\s+/)[0];
    const startMs = parseTimestampToMs(startRaw);
    const endMs = parseTimestampToMs(endRaw);
    const textLines = lines.slice(arrowIdx + 1).map(stripSubtitleMarkup).filter(Boolean);
    if (textLines.length === 0) continue;

    results.push({
      startMs,
      endMs: Math.max(endMs, startMs + 200),
      text: textLines.join('\n'),
    });
  }

  return results;
}

export function isLikelyThai(text: string): boolean {
  const thaiChars = (text.match(/[\u0E00-\u0E7F]/g) || []).length;
  return thaiChars >= 2;
}

export function rawCuesToSubtitleCues(
  raw: Array<{ startMs: number; endMs: number; text: string }>,
  targetTrack: 'auto' | 'source' | 'thai' = 'auto'
): SubtitleCue[] {
  return raw.map((item) => {
    const thai = targetTrack === 'thai' || (targetTrack === 'auto' && isLikelyThai(item.text));
    return {
      id: createCueId(),
      startMs: item.startMs,
      endMs: item.endMs,
      sourceText: thai ? '' : item.text,
      thaiText: thai ? item.text : '',
    };
  });
}

export function serializeCuesToSrt(
  cues: SubtitleCue[],
  mode: 'thai' | 'source' | 'bilingual' = 'thai'
): string {
  const blocks: string[] = [];
  let idx = 1;
  for (const cue of cues) {
    let text = '';
    if (mode === 'source') {
      text = cue.sourceText.trim() || cue.thaiText.trim();
    } else if (mode === 'bilingual') {
      const th = cue.thaiText.trim();
      const src = cue.sourceText.trim();
      text = th && src && th !== src ? `${th}\n${src}` : th || src;
    } else {
      text = cue.thaiText.trim() || cue.sourceText.trim();
    }
    if (!text) continue;
    blocks.push(`${idx}\n${formatMsToSrt(cue.startMs)} --> ${formatMsToSrt(cue.endMs)}\n${text}`);
    idx += 1;
  }
  return blocks.join('\n\n') + '\n';
}

export function mergeTranslatedSrt(
  existingCues: SubtitleCue[],
  translatedRawText: string
): { merged: SubtitleCue[]; matchedCount: number; parsedCount: number } {
  const parsed = parseRawSrtOrVtt(translatedRawText);
  if (parsed.length === 0) {
    return { merged: existingCues, matchedCount: 0, parsedCount: 0 };
  }

  if (existingCues.length === 0) {
    return {
      merged: rawCuesToSubtitleCues(parsed, 'thai'),
      matchedCount: parsed.length,
      parsedCount: parsed.length,
    };
  }

  let matchedCount = 0;

  // If count matches identically, map 1-to-1 by index for 100% accuracy
  if (parsed.length === existingCues.length) {
    const merged = existingCues.map((cue, idx) => {
      matchedCount += 1;
      return {
        ...cue,
        thaiText: parsed[idx].text,
      };
    });
    return { merged, matchedCount, parsedCount: parsed.length };
  }

  // Otherwise match by closest timestamp within 1200ms
  const used = new Set<number>();
  const merged = existingCues.map((cue) => {
    let bestIdx = -1;
    let bestDiff = Infinity;
    for (let i = 0; i < parsed.length; i += 1) {
      if (used.has(i)) continue;
      const diff = Math.abs(parsed[i].startMs - cue.startMs);
      if (diff < bestDiff && diff <= 1200) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      used.add(bestIdx);
      matchedCount += 1;
      return { ...cue, thaiText: parsed[bestIdx].text };
    }
    return cue;
  });

  return { merged, matchedCount, parsedCount: parsed.length };
}

export function buildAiTranslationPrompt(
  cues: SubtitleCue[],
  tone: 'vlog' | 'fansub' | 'formal',
  customNotes: string
): string {
  const toneGuide =
    tone === 'fansub'
      ? 'โทนแฟนซับไอดอล/วาไรตี้เกาหลี: เป็นธรรมชาติ สนุก น่ารัก ใช้สรรพนามและคำลงท้ายที่เหมาะกับบุคลิกคนพูด กระชับอ่านทันใน 1-2 บรรทัด'
      : tone === 'formal'
        ? 'โทนสุภาพ/สารคดี: ภาษาไทยสละสลวย ถูกต้องตามบริบท อ่านเข้าใจง่าย'
        : 'โทน Vlog ธรรมชาติ: เหมือนคนไทยคุยกันจริง ไม่แปลตรงตัวแข็งๆ กระชับ อ่านทันตอนดูคลิป';

  const sourceSrt = serializeCuesToSrt(cues, 'source').trim();

  return [
    'ช่วยแปลไฟล์ซับไตเติล (.SRT) ด้านล่างนี้เป็นภาษาไทย โดยคงหมายเลขลำดับและ Timestamp เดิมทุกบรรทัดแบบเป๊ะๆ ห้ามตัดหรือรวมบรรทัด:',
    `- สไตล์การแปล: ${toneGuide}`,
    customNotes.trim() ? `- บริบทเพิ่มเติม: ${customNotes.trim()}` : '',
    '- รูปแบบผลลัพธ์: ตอบกลับมาเป็นโค้ดบล็อก .SRT ภาษาไทยล้วน เพื่อให้ก๊อปวางกลับเข้าโปรแกรม Sub Studio ได้ทันที',
    '',
    '```srt',
    sourceSrt,
    '```',
  ]
    .filter(Boolean)
    .join('\n');
}
