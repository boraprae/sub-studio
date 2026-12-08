import React, { useMemo, useRef, useState } from 'react';
import { Check, ClipboardCopy, FileUp, Sparkles, X } from 'lucide-react';
import { SubtitleCue } from '../types';
import {
  buildAiTranslationPrompt,
  mergeTranslatedSrt,
  parseRawSrtOrVtt,
} from '../utils/subtitles';

interface AiWorkflowModalProps {
  cues: SubtitleCue[];
  onClose: () => void;
  onApplyMergedCues: (merged: SubtitleCue[], summary: string) => void;
}

export const AiWorkflowModal: React.FC<AiWorkflowModalProps> = ({
  cues,
  onClose,
  onApplyMergedCues,
}) => {
  const [tab, setTab] = useState<'copy' | 'paste'>('copy');
  const [tone, setTone] = useState<'vlog' | 'fansub' | 'formal'>('fansub');
  const [customNotes, setCustomNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const [pastedSrt, setPastedSrt] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const promptText = useMemo(
    () => buildAiTranslationPrompt(cues, tone, customNotes),
    [cues, tone, customNotes]
  );

  const previewMerge = useMemo(() => {
    if (!pastedSrt.trim()) return null;
    const parsed = parseRawSrtOrVtt(pastedSrt);
    if (parsed.length === 0) return { parsedCount: 0, matchedCount: 0, merged: cues };
    return mergeTranslatedSrt(cues, pastedSrt);
  }, [cues, pastedSrt]);

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(promptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFilePick = async (file: File) => {
    const text = await file.text();
    setPastedSrt(text);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Sparkles size={18} color="#38bdf8" />
            เวิร์กโฟลว์แปลซับด้วย AI (Antigravity / ChatGPT / Gemini)
          </h2>
          <button className="btn btn-sm btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'copy' ? 'active' : ''}`}
              onClick={() => setTab('copy')}
            >
              1. ก๊อป Prompt + SRT ส่งให้ AI แปล
            </button>
            <button
              className={`tab-btn ${tab === 'paste' ? 'active' : ''}`}
              onClick={() => setTab('paste')}
            >
              2. วาง / นำเข้า SRT ภาษาไทยที่แปลแล้ว
            </button>
          </div>

          {tab === 'copy' ? (
            <>
              <div className="alert-box alert-info">
                ก๊อปข้อความด้านล่างไปวางในแชท Antigravity หรือ AI ที่ใช้อยู่ได้เลย ระบบจะส่งทั้งคำสั่งคุมโทนภาษาและ <strong>Timestamp เดิมครบ {cues.length} บรรทัด</strong> เมื่อได้ซับไทยกลับมาให้สลับไปแท็บที่ 2 เพื่อวางทับเฉพาะฝั่งภาษาไทย (ต้นฉบับภาษาอังกฤษยังคงอยู่ให้ตรวจเทียบได้)
              </div>

              <div className="controls-grid">
                <div className="field">
                  <span className="field-label">โทนภาษาไทยที่ต้องการ</span>
                  <select
                    className="select"
                    value={tone}
                    onChange={(e) => setTone(e.target.value as 'vlog' | 'fansub' | 'formal')}
                  >
                    <option value="fansub">แฟนซับไอดอล / วาไรตี้เกาหลี (เป็นธรรมชาติ น่ารัก กระชับ)</option>
                    <option value="vlog">Vlog ทั่วไป (ภาษาพูดธรรมชาติ อ่านลื่น)</option>
                    <option value="formal">สุภาพ / สารคดี / สัมภาษณ์</option>
                  </select>
                </div>

                <div className="field">
                  <span className="field-label">บริบทเพิ่มเติม (ไม่บังคับ)</span>
                  <input
                    className="input"
                    placeholder="เช่น ชื่อคนพูด ชูก้า แทนตัวเองว่า ผม / พูดกับแฟนคลับ"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                  />
                </div>
              </div>

              <textarea
                className="textarea"
                readOnly
                rows={11}
                style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 }}
                value={promptText}
              />
            </>
          ) : (
            <>
              <div className="alert-box alert-info">
                วางข้อความ <strong>.SRT ภาษาไทย</strong> ที่แปลแล้วลงในช่องด้านล่าง หรือเลือกไฟล์ <code>.srt</code> ภาษาไทย ระบบจะจับคู่ตามลำดับและ Timestamp ให้อัตโนมัติโดยไม่ลบข้อความต้นฉบับภาษาอังกฤษ
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <FileUp size={14} /> เลือกไฟล์ .SRT ภาษาไทยจากเครื่อง
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".srt,.vtt,text/plain"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFilePick(f);
                    e.target.value = '';
                  }}
                />
              </div>

              <textarea
                className="textarea"
                rows={10}
                placeholder={'1\n00:00:01,000 --> 00:00:03,500\nสวัสดีครับทุกคน วันนี้มาเที่ยวภูเก็ตกัน...'}
                value={pastedSrt}
                onChange={(e) => setPastedSrt(e.target.value)}
              />

              {previewMerge && (
                <div
                  className={`alert-box ${previewMerge.matchedCount > 0 ? 'alert-success' : 'alert-error'}`}
                >
                  {previewMerge.parsedCount === 0
                    ? 'ยังอ่านรูปแบบ Timestamp (.SRT) ไม่ได้ กรุณาตรวจสอบว่ามีบรรทัดเวลา เช่น 00:00:01,000 --> 00:00:03,500'
                    : `ตรวจพบซับที่แปลแล้ว ${previewMerge.parsedCount} บรรทัด — จับคู่เข้ากับต้นฉบับได้ ${previewMerge.matchedCount} / ${cues.length} บรรทัด`}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            ปิด
          </button>
          {tab === 'copy' ? (
            <button className="btn btn-primary" onClick={handleCopyPrompt}>
              {copied ? <Check size={15} /> : <ClipboardCopy size={15} />}
              {copied ? 'คัดลอกแล้ว! เอาไปวางในแชทได้เลย' : 'คัดลอก Prompt + SRT'}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={!previewMerge || previewMerge.matchedCount === 0}
              onClick={() => {
                if (!previewMerge) return;
                onApplyMergedCues(
                  previewMerge.merged,
                  `นำเข้าคำแปลภาษาไทยสำเร็จ ${previewMerge.matchedCount} บรรทัด`
                );
                onClose();
              }}
            >
              <Check size={15} /> นำเข้าคำแปลภาษาไทย ({previewMerge?.matchedCount || 0} บรรทัด)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
