import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  FileUp,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CueStyleOverride,
  FontOption,
  SubtitleCue,
  SubtitleStyle,
  WorkspaceFiles,
} from '../types';
import {
  createCueId,
  formatMsToSrt,
  parseTimestampToMs,
} from '../utils/subtitles';

interface SubtitleListProps {
  cues: SubtitleCue[];
  activeCueId: string | null;
  currentTimeMs: number;
  globalStyle: SubtitleStyle;
  fonts: FontOption[];
  workspace: WorkspaceFiles | null;
  onChangeCues: (next: SubtitleCue[]) => void;
  onSeekTo: (ms: number) => void;
  onImportSubtitleFile: (file: File, targetTrack: 'auto' | 'source' | 'thai') => void;
  onLoadWorkspaceSubtitle: (path: string) => void;
  onOpenAiModal: () => void;
}

const QUICK_COLORS = ['#FFFFFF', '#FDE047', '#7DD3FC', '#F9A8D4', '#86EFAC', '#FDBA74'];

function hasStyleOverride(override?: CueStyleOverride): boolean {
  if (!override) return false;
  return Object.values(override).some((v) => v !== undefined);
}

function summarizeOverride(override: CueStyleOverride | undefined): string {
  if (!override) return '';
  const parts: string[] = [];
  if (override.fontSize !== undefined) parts.push(`${override.fontSize}px`);
  if (override.fontFamily) parts.push(override.fontFamily);
  if (override.alignment) {
    parts.push(override.alignment === 'top' ? 'บน' : override.alignment === 'middle' ? 'กลาง' : 'ล่าง');
  }
  if (override.primaryColor) parts.push('สีเฉพาะ');
  if (override.italic) parts.push('เอียง');
  if (override.boxEnabled !== undefined) parts.push(override.boxEnabled ? 'กล่อง' : 'ขอบ');
  return parts.join(' • ') || 'ปรับสไตล์';
}

export const SubtitleList: React.FC<SubtitleListProps> = ({
  cues,
  activeCueId,
  currentTimeMs,
  globalStyle,
  fonts,
  workspace,
  onChangeCues,
  onSeekTo,
  onImportSubtitleFile,
  onLoadWorkspaceSubtitle,
  onOpenAiModal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'untranslated' | 'translated' | 'styled'>('all');
  const [shiftMs, setShiftMs] = useState(100);
  const [editingStyleCueId, setEditingStyleCueId] = useState<string | null>(null);

  const translatedCount = useMemo(
    () => cues.filter((c) => c.thaiText.trim().length > 0).length,
    [cues]
  );

  const styledCount = useMemo(
    () => cues.filter((c) => hasStyleOverride(c.styleOverride)).length,
    [cues]
  );

  const visibleCues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cues
      .map((cue, index) => ({ cue, index }))
      .filter(({ cue }) => {
        if (filter === 'untranslated' && cue.thaiText.trim().length > 0) return false;
        if (filter === 'translated' && cue.thaiText.trim().length === 0) return false;
        if (filter === 'styled' && !hasStyleOverride(cue.styleOverride)) return false;
        if (!q) return true;
        return (
          cue.sourceText.toLowerCase().includes(q) ||
          cue.thaiText.toLowerCase().includes(q)
        );
      });
  }, [cues, search, filter]);

  const updateCue = (id: string, patch: Partial<SubtitleCue>) => {
    onChangeCues(cues.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const updateCueOverride = (id: string, patch: Partial<CueStyleOverride>) => {
    onChangeCues(
      cues.map((c) => {
        if (c.id !== id) return c;
        const merged: CueStyleOverride = { ...(c.styleOverride || {}), ...patch };
        // Remove undefined keys cleanly
        const cleaned = Object.fromEntries(
          Object.entries(merged).filter(([, v]) => v !== undefined)
        ) as CueStyleOverride;
        return {
          ...c,
          styleOverride: Object.keys(cleaned).length > 0 ? cleaned : undefined,
        };
      })
    );
  };

  const clearCueOverride = (id: string) => {
    updateCue(id, { styleOverride: undefined });
  };

  const deleteCue = (id: string) => {
    if (editingStyleCueId === id) setEditingStyleCueId(null);
    onChangeCues(cues.filter((c) => c.id !== id));
  };

  const addCueAtCurrentTime = () => {
    const startMs = Math.max(0, currentTimeMs);
    const newCue: SubtitleCue = {
      id: createCueId(),
      startMs,
      endMs: startMs + 2500,
      sourceText: '',
      thaiText: '',
    };
    const next = [...cues, newCue].sort((a, b) => a.startMs - b.startMs);
    onChangeCues(next);
  };

  const applyGlobalShift = (deltaMs: number) => {
    if (!deltaMs || cues.length === 0) return;
    onChangeCues(
      cues.map((c) => ({
        ...c,
        startMs: Math.max(0, c.startMs + deltaMs),
        endMs: Math.max(200, c.endMs + deltaMs),
      }))
    );
  };

  const fontGroups = useMemo(() => {
    const list: FontOption[] =
      fonts.length > 0
        ? fonts
        : [
            { family: 'IBM Plex Sans Thai Looped', label: 'IBM Plex Sans Thai Looped (มีหัว)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Sarabun', label: 'Sarabun (มีหัว)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Maitree', label: 'Maitree (มีหัว)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Taviraj', label: 'Taviraj (มีหัว)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Itim', label: 'Itim (มีหัว ลายมือ)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Sriracha', label: 'Sriracha (มีหัว ลายมือ)', category: 'looped', fileName: '', filePath: '', isBundled: true },
            { family: 'Kanit', label: 'Kanit (ไม่มีหัว)', category: 'modern', fileName: '', filePath: '', isBundled: true },
            { family: 'Prompt', label: 'Prompt (ไม่มีหัว)', category: 'modern', fileName: '', filePath: '', isBundled: true },
            { family: 'Noto Sans Thai', label: 'Noto Sans Thai (ไม่มีหัว)', category: 'modern', fileName: '', filePath: '', isBundled: true },
          ];
    return {
      looped: list.filter((f) => f.category === 'looped'),
      modern: list.filter((f) => f.category === 'modern'),
      system: list.filter((f) => f.category === 'system'),
    };
  }, [fonts]);

  return (
    <>
      <div className="sub-toolbar">
        <div className="sub-toolbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={14} /> นำเข้า .SRT / .VTT
            </button>
            <button
              className="btn btn-sm btn-ai"
              disabled={cues.length === 0}
              onClick={onOpenAiModal}
            >
              <Sparkles size={14} /> แปลด้วย AI / วางซับไทย
            </button>
            <button className="btn btn-sm" onClick={addCueAtCurrentTime}>
              <Plus size={14} /> เพิ่มบรรทัด
            </button>
          </div>

          <div className="sub-stats">
            <span>
              ทั้งหมด <strong>{cues.length}</strong>
            </span>
            <span>
              แปลแล้ว <strong style={{ color: '#6ee7b7' }}>{translatedCount}</strong>
            </span>
            {styledCount > 0 && (
              <span>
                แต่งเฉพาะ <strong style={{ color: '#fcd34d' }}>{styledCount}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="sub-toolbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 180 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
              />
              <input
                className="input"
                style={{ width: '100%', paddingLeft: 30, height: 30, fontSize: 12 }}
                placeholder="ค้นหาคำต้นฉบับหรือคำแปลไทย..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ height: 30, padding: '0 8px', fontSize: 12 }}
              value={filter}
              onChange={(e) =>
                setFilter(e.target.value as 'all' | 'untranslated' | 'translated' | 'styled')
              }
            >
              <option value="all">ทั้งหมด</option>
              <option value="untranslated">ยังไม่แปล</option>
              <option value="translated">แปลแล้ว</option>
              <option value="styled">แต่งสไตล์เฉพาะ ({styledCount})</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Clock size={13} color="#94a3b8" />
            <span style={{ fontSize: 11, color: '#94a3b8' }}>เลื่อนเวลา:</span>
            <input
              type="number"
              className="input"
              style={{ width: 64, height: 28, fontSize: 12, padding: '2px 6px' }}
              step={50}
              value={shiftMs}
              onChange={(e) => setShiftMs(Number(e.target.value) || 0)}
            />
            <span style={{ fontSize: 11, color: '#64748b' }}>ms</span>
            <button
              className="btn btn-sm"
              style={{ height: 28, padding: '0 7px' }}
              disabled={cues.length === 0}
              onClick={() => applyGlobalShift(-Math.abs(shiftMs))}
              title="เลื่อนซับเร็วขึ้น"
            >
              -
            </button>
            <button
              className="btn btn-sm"
              style={{ height: 28, padding: '0 7px' }}
              disabled={cues.length === 0}
              onClick={() => applyGlobalShift(Math.abs(shiftMs))}
              title="เลื่อนซับช้าลง"
            >
              +
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".srt,.vtt,text/plain"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportSubtitleFile(file, 'auto');
            e.target.value = '';
          }}
        />
      </div>

      <div className="sub-list">
        {cues.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              maxWidth: 380,
              color: '#94a3b8',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: 24,
            }}
          >
            <FileUp size={34} color="#38bdf8" />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#f1f5f9' }}>
              ยังไม่มีไฟล์ซับไตเติล
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>
              นำเข้าไฟล์ <strong>.SRT</strong> หรือ <strong>.VTT</strong> ภาษาอังกฤษ (หรือภาษาไทยที่แปลแล้ว) เพื่อเริ่มแก้ไขและดูพรีวิวบนวิดีโอแบบเรียลไทม์
            </div>
            <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
              <FileUp size={15} /> เลือกไฟล์ .SRT / .VTT
            </button>
            {workspace && workspace.subtitles.length > 0 && (
              <div className="workspace-pill-list">
                {workspace.subtitles.map((s) => (
                  <button
                    key={s.path}
                    className="btn btn-sm"
                    onClick={() => onLoadWorkspaceSubtitle(s.path)}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          visibleCues.map(({ cue, index }) => {
            const isActive = cue.id === activeCueId;
            const isEditingStyle = editingStyleCueId === cue.id;
            const customized = hasStyleOverride(cue.styleOverride);
            const effectiveSize = cue.styleOverride?.fontSize ?? globalStyle.fontSize;
            const effectiveColor = cue.styleOverride?.primaryColor ?? globalStyle.primaryColor;
            const effectiveMarginV = cue.styleOverride?.marginV ?? globalStyle.marginV;

            return (
              <div key={cue.id} className={`cue-card ${isActive ? 'active' : ''}`}>
                <div className="cue-header">
                  <div className="cue-meta">
                    <span
                      className="cue-index"
                      onClick={() => onSeekTo(cue.startMs)}
                      title="คลิกเพื่อกระโดดวิดีโอไปวินาทีนี้"
                    >
                      #{index + 1}
                    </span>

                    <input
                      className="input time-input"
                      defaultValue={formatMsToSrt(cue.startMs)}
                      key={`${cue.id}_s_${cue.startMs}`}
                      onBlur={(e) => {
                        const parsed = parseTimestampToMs(e.target.value);
                        if (parsed !== cue.startMs) {
                          updateCue(cue.id, {
                            startMs: parsed,
                            endMs: Math.max(cue.endMs, parsed + 200),
                          });
                        }
                      }}
                    />
                    <span style={{ fontSize: 11, color: '#64748b' }}>→</span>
                    <input
                      className="input time-input"
                      defaultValue={formatMsToSrt(cue.endMs)}
                      key={`${cue.id}_e_${cue.endMs}`}
                      onBlur={(e) => {
                        const parsed = parseTimestampToMs(e.target.value);
                        if (parsed !== cue.endMs) {
                          updateCue(cue.id, {
                            endMs: Math.max(cue.startMs + 200, parsed),
                          });
                        }
                      }}
                    />
                    <span style={{ fontSize: 11, color: '#64748b' }}>
                      {((cue.endMs - cue.startMs) / 1000).toFixed(1)}s
                    </span>

                    {customized && (
                      <span className="override-badge">
                        {summarizeOverride(cue.styleOverride)}
                      </span>
                    )}
                  </div>

                  <div className="cue-actions">
                    <button
                      className={`btn btn-sm btn-icon btn-pencil ${isEditingStyle ? 'active' : ''} ${customized ? 'has-override' : ''}`}
                      onClick={() => {
                        onSeekTo(cue.startMs);
                        setEditingStyleCueId(isEditingStyle ? null : cue.id);
                      }}
                      title="แก้สไตล์เฉพาะประโยคนี้ (ขนาด / ฟอนต์ / สี / ตำแหน่ง)"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      className="btn btn-sm btn-icon btn-danger-ghost"
                      onClick={() => deleteCue(cue.id)}
                      title="ลบบรรทัดนี้"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {cue.sourceText && (
                  <div
                    className="cue-source-box"
                    onClick={() => onSeekTo(cue.startMs)}
                    style={{ cursor: 'pointer' }}
                    title="ข้อความต้นฉบับ (คลิกเพื่อดูช่วงนี้ในวิดีโอ)"
                  >
                    {cue.sourceText}
                  </div>
                )}

                <textarea
                  className="textarea cue-thai-input"
                  rows={2}
                  placeholder={
                    cue.sourceText
                      ? 'พิมพ์คำแปลภาษาไทยที่นี่... (ปล่อยว่างไว้จะใช้ข้อความต้นฉบับแทน)'
                      : 'พิมพ์ข้อความซับภาษาไทยที่นี่...'
                  }
                  value={cue.thaiText}
                  onFocus={() => onSeekTo(cue.startMs)}
                  onChange={(e) => updateCue(cue.id, { thaiText: e.target.value })}
                />

                {isEditingStyle && (
                  <div className="cue-style-drawer">
                    <div className="cue-style-drawer-header">
                      <span>
                        <Pencil size={12} style={{ verticalAlign: -2, marginRight: 5 }} />
                        ปรับสไตล์เฉพาะประโยค #{index + 1}
                      </span>
                      {customized && (
                        <button
                          className="btn btn-sm"
                          style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                          onClick={() => clearCueOverride(cue.id)}
                        >
                          <RotateCcw size={11} /> กลับไปใช้ค่าหลัก
                        </button>
                      )}
                    </div>

                    <div className="field">
                      <div className="field-row">
                        <span className="field-label">ขนาดตัวอักษรเฉพาะประโยคนี้</span>
                        <span className="field-value">
                          {effectiveSize} px{' '}
                          {cue.styleOverride?.fontSize === undefined ? '(ค่าหลัก)' : ''}
                        </span>
                      </div>
                      <div className="quick-chips">
                        {[
                          { label: 'เล็กมาก (70%)', val: Math.max(20, Math.round(globalStyle.fontSize * 0.7)) },
                          { label: 'เล็ก (85%)', val: Math.max(22, Math.round(globalStyle.fontSize * 0.85)) },
                          { label: 'ค่าหลัก (100%)', val: undefined },
                          { label: 'ใหญ่ (120%)', val: Math.min(120, Math.round(globalStyle.fontSize * 1.2)) },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            className={`quick-chip ${
                              opt.val === undefined
                                ? cue.styleOverride?.fontSize === undefined
                                  ? 'active'
                                  : ''
                                : cue.styleOverride?.fontSize === opt.val
                                  ? 'active'
                                  : ''
                            }`}
                            onClick={() => updateCueOverride(cue.id, { fontSize: opt.val })}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={120}
                        value={effectiveSize}
                        onChange={(e) =>
                          updateCueOverride(cue.id, { fontSize: Number(e.target.value) })
                        }
                        style={{ accentColor: '#38bdf8' }}
                      />
                    </div>

                    <div className="controls-grid">
                      <div className="field">
                        <span className="field-label">ฟอนต์เฉพาะประโยคนี้</span>
                        <select
                          className="select"
                          style={{ height: 32, fontSize: 12 }}
                          value={cue.styleOverride?.fontFamily || ''}
                          onChange={(e) =>
                            updateCueOverride(cue.id, {
                              fontFamily: e.target.value || undefined,
                            })
                          }
                        >
                          <option value="">ใช้ฟอนต์หลัก ({globalStyle.fontFamily})</option>
                          <optgroup label="ฟอนต์ไทยแบบมีหัว (Looped)">
                            {fontGroups.looped.map((f) => (
                              <option key={f.family} value={f.family}>
                                {f.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="ฟอนต์ไทยแบบไม่มีหัว (Modern)">
                            {fontGroups.modern.map((f) => (
                              <option key={f.family} value={f.family}>
                                {f.label}
                              </option>
                            ))}
                          </optgroup>
                          {fontGroups.system.length > 0 && (
                            <optgroup label="ฟอนต์มาตรฐาน Windows">
                              {fontGroups.system.map((f) => (
                                <option key={f.family} value={f.family}>
                                  {f.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>

                      <div className="field">
                        <span className="field-label">ตำแหน่งเฉพาะประโยคนี้</span>
                        <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                          {(
                            [
                              { val: undefined, label: 'หลัก' },
                              { val: 'bottom', label: 'ล่าง' },
                              { val: 'middle', label: 'กลาง' },
                              { val: 'top', label: 'บน' },
                            ] as const
                          ).map((pos) => (
                            <button
                              key={pos.label}
                              className={cue.styleOverride?.alignment === pos.val ? 'active' : ''}
                              onClick={() => updateCueOverride(cue.id, { alignment: pos.val })}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="field">
                        <span className="field-label">สีข้อความ</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {QUICK_COLORS.map((hex) => (
                            <button
                              key={hex}
                              className={`color-swatch ${
                                cue.styleOverride?.primaryColor?.toUpperCase() === hex ? 'active' : ''
                              }`}
                              style={{ backgroundColor: hex }}
                              title={hex}
                              onClick={() => updateCueOverride(cue.id, { primaryColor: hex })}
                            />
                          ))}
                          <input
                            type="color"
                            value={effectiveColor}
                            onChange={(e) =>
                              updateCueOverride(cue.id, { primaryColor: e.target.value })
                            }
                            style={{ width: 24, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                            title="เลือกสีเอง"
                          />
                        </div>
                      </div>

                      <div className="field">
                        <div className="field-row">
                          <span className="field-label">ระยะห่างขอบ (บน/ล่าง)</span>
                          <span className="field-value">
                            {effectiveMarginV} px
                            {cue.styleOverride?.marginV === undefined ? ' (หลัก)' : ''}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={280}
                          value={effectiveMarginV}
                          onChange={(e) =>
                            updateCueOverride(cue.id, { marginV: Number(e.target.value) })
                          }
                          style={{ accentColor: '#38bdf8' }}
                        />
                      </div>
                    </div>

                    <div className="quick-chips">
                      <button
                        className={`quick-chip ${cue.styleOverride?.italic ? 'active' : ''}`}
                        onClick={() =>
                          updateCueOverride(cue.id, {
                            italic: cue.styleOverride?.italic ? undefined : true,
                          })
                        }
                      >
                        ตัวเอียง (Italic)
                      </button>
                      <button
                        className={`quick-chip ${
                          cue.styleOverride?.bold === false ? 'active' : ''
                        }`}
                        onClick={() =>
                          updateCueOverride(cue.id, {
                            bold: cue.styleOverride?.bold === false ? undefined : false,
                          })
                        }
                      >
                        ตัวบาง (ไม่หนา)
                      </button>
                      <button
                        className={`quick-chip ${
                          cue.styleOverride?.boxEnabled === true ? 'active' : ''
                        }`}
                        onClick={() =>
                          updateCueOverride(cue.id, {
                            boxEnabled: cue.styleOverride?.boxEnabled === true ? undefined : true,
                          })
                        }
                      >
                        ใส่กล่องพื้นหลังดำ
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </>
  );
};
