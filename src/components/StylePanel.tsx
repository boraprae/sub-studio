import React, { useRef } from 'react';
import { Image as ImageIcon, Palette, RotateCcw, Upload } from 'lucide-react';
import {
  DEFAULT_LOGO,
  DEFAULT_STYLE,
  FontOption,
  LogoConfig,
  LogoOption,
  STYLE_PRESETS,
  SubtitleStyle,
} from '../types';

interface StylePanelProps {
  style: SubtitleStyle;
  fonts: FontOption[];
  logo: LogoConfig;
  logos: LogoOption[];
  onChange: (next: SubtitleStyle) => void;
  onChangeLogo: (next: LogoConfig) => void;
  onUploadLogo: (file: File) => void;
}

export const StylePanel: React.FC<StylePanelProps> = ({
  style,
  fonts,
  logo,
  logos,
  onChange,
  onChangeLogo,
  onUploadLogo,
}) => {
  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const update = <K extends keyof SubtitleStyle>(key: K, value: SubtitleStyle[K]) => {
    onChange({ ...style, [key]: value });
  };
  const updateLogo = <K extends keyof LogoConfig>(key: K, value: LogoConfig[K]) => {
    onChangeLogo({ ...logo, [key]: value });
  };

  return (
    <div className="style-section">
      <div className="section-header">
        <h3 className="section-title">
          <Palette size={16} color="#10b981" />
          สไตล์ซับไตเติลไทย (ตรงกับไฟล์ Export .ASS / Hard-Sub)
        </h3>
        <button
          className="btn btn-sm"
          onClick={() => onChange(DEFAULT_STYLE)}
          title="รีเซ็ตสไตล์เริ่มต้น"
        >
          <RotateCcw size={12} /> รีเซ็ต
        </button>
      </div>

      <div className="preset-grid">
        {STYLE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            className="preset-card"
            onClick={() => onChange({ ...style, ...preset.patch })}
          >
            <div className="preset-card-title">{preset.name}</div>
            <div className="preset-card-desc">{preset.desc}</div>
          </button>
        ))}
      </div>

      <div className="controls-grid">
        <div className="field">
          <span className="field-label">ฟอนต์ภาษาไทย (มีหัว / ไม่มีหัว)</span>
          <select
            className="select"
            value={style.fontFamily}
            onChange={(e) => update('fontFamily', e.target.value)}
          >
            {(() => {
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
              const looped = list.filter((f) => f.category === 'looped');
              const modern = list.filter((f) => f.category === 'modern');
              const system = list.filter((f) => f.category === 'system');
              return (
                <>
                  <optgroup label="ฟอนต์ไทยแบบมีหัว (Looped)">
                    {looped.map((font) => (
                      <option key={font.family} value={font.family}>
                        {font.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="ฟอนต์ไทยแบบไม่มีหัว (Modern)">
                    {modern.map((font) => (
                      <option key={font.family} value={font.family}>
                        {font.label}
                      </option>
                    ))}
                  </optgroup>
                  {system.length > 0 && (
                    <optgroup label="ฟอนต์มาตรฐาน Windows">
                      {system.map((font) => (
                        <option key={font.family} value={font.family}>
                          {font.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              );
            })()}
          </select>
        </div>

        <div className="field">
          <span className="field-label">ตำแหน่งซับ</span>
          <div className="segmented">
            <button
              className={style.alignment === 'bottom' ? 'active' : ''}
              onClick={() => update('alignment', 'bottom')}
            >
              ล่าง
            </button>
            <button
              className={style.alignment === 'middle' ? 'active' : ''}
              onClick={() => update('alignment', 'middle')}
            >
              กลาง
            </button>
            <button
              className={style.alignment === 'top' ? 'active' : ''}
              onClick={() => update('alignment', 'top')}
            >
              บน
            </button>
          </div>
        </div>

        <div className="field">
          <div className="field-row">
            <span className="field-label">ขนาดตัวอักษร (px บนความชัดจริง)</span>
            <span className="field-value">{style.fontSize} px</span>
          </div>
          <input
            type="range"
            min={24}
            max={120}
            value={style.fontSize}
            onChange={(e) => update('fontSize', Number(e.target.value))}
            style={{ accentColor: '#10b981' }}
          />
        </div>

        <div className="field">
          <div className="field-row">
            <span className="field-label">ระยะห่างจากขอบจอ (บน/ล่าง)</span>
            <span className="field-value">{style.marginV} px</span>
          </div>
          <input
            type="range"
            min={10}
            max={260}
            value={style.marginV}
            onChange={(e) => update('marginV', Number(e.target.value))}
            style={{ accentColor: '#10b981' }}
          />
        </div>

        <div className="field">
          <span className="field-label">สีข้อความซับไทย</span>
          <label className="color-input-wrap">
            <input
              type="color"
              value={style.primaryColor}
              onChange={(e) => update('primaryColor', e.target.value)}
            />
            <span>{style.primaryColor.toUpperCase()}</span>
          </label>
        </div>

        {!style.boxEnabled ? (
          <div className="field">
            <span className="field-label">สีขอบตัวอักษร</span>
            <label className="color-input-wrap">
              <input
                type="color"
                value={style.outlineColor}
                onChange={(e) => update('outlineColor', e.target.value)}
              />
              <span>{style.outlineColor.toUpperCase()}</span>
            </label>
          </div>
        ) : (
          <div className="field">
            <span className="field-label">สีกล่องพื้นหลัง</span>
            <label className="color-input-wrap">
              <input
                type="color"
                value={style.boxColor}
                onChange={(e) => update('boxColor', e.target.value)}
              />
              <span>{style.boxColor.toUpperCase()}</span>
            </label>
          </div>
        )}

        {!style.boxEnabled ? (
          <div className="field">
            <div className="field-row">
              <span className="field-label">ความหนาขอบ</span>
              <span className="field-value">{style.outlineWidth.toFixed(1)} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={style.outlineWidth}
              onChange={(e) => update('outlineWidth', Number(e.target.value))}
              style={{ accentColor: '#10b981' }}
            />
          </div>
        ) : (
          <div className="field">
            <div className="field-row">
              <span className="field-label">ความทึบกล่องพื้นหลัง</span>
              <span className="field-value">{Math.round(style.boxOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={style.boxOpacity}
              onChange={(e) => update('boxOpacity', Number(e.target.value))}
              style={{ accentColor: '#10b981' }}
            />
          </div>
        )}

        <div className="field">
          <div className="field-row">
            <span className="field-label">เงาตกกระทบ (Shadow)</span>
            <span className="field-value">{style.shadowDepth.toFixed(1)} px</span>
          </div>
          <input
            type="range"
            min={0}
            max={6}
            step={0.5}
            disabled={style.boxEnabled}
            value={style.shadowDepth}
            onChange={(e) => update('shadowDepth', Number(e.target.value))}
            style={{ accentColor: '#10b981' }}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <label className="toggle-row">
          <span>ตัวหนา (Bold)</span>
          <input
            type="checkbox"
            checked={style.bold}
            onChange={(e) => update('bold', e.target.checked)}
          />
        </label>
        <label className="toggle-row">
          <span>กล่องพื้นหลัง</span>
          <input
            type="checkbox"
            checked={style.boxEnabled}
            onChange={(e) => update('boxEnabled', e.target.checked)}
          />
        </label>
        <label className="toggle-row">
          <span>ซับ 2 ภาษา (ไทย+EN)</span>
          <input
            type="checkbox"
            checked={style.bilingual}
            onChange={(e) => update('bilingual', e.target.checked)}
          />
        </label>
      </div>

      {/* Logo / Watermark Controls */}
      <div
        style={{
          marginTop: 6,
          paddingTop: 14,
          borderTop: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div className="section-header">
          <h3 className="section-title">
            <ImageIcon size={16} color="#38bdf8" />
            โลโก้ / ลายน้ำตลอดคลิป (Logo Watermark)
          </h3>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-sm"
              onClick={() => logoFileRef.current?.click()}
              title="อัปโหลดไฟล์โลโก้ .PNG พื้นหลังโปร่งใส"
            >
              <Upload size={12} /> เพิ่มโลโก้
            </button>
            <button
              className="btn btn-sm"
              onClick={() => onChangeLogo(DEFAULT_LOGO)}
              title="รีเซ็ตค่าโลโก้เริ่มต้น"
            >
              <RotateCcw size={12} />
            </button>
          </div>
          <input
            ref={logoFileRef}
            type="file"
            accept="image/png,image/webp,image/jpeg"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadLogo(f);
              e.target.value = '';
            }}
          />
        </div>

        <label className="toggle-row">
          <span>แปะโลโก้ตั้งแต่ต้นคลิปจนจบคลิป (Hard Sub .MP4)</span>
          <input
            type="checkbox"
            checked={logo.enabled}
            onChange={(e) => updateLogo('enabled', e.target.checked)}
          />
        </label>

        {logo.enabled && (
          <div className="controls-grid">
            <div className="field">
              <span className="field-label">เลือกไฟล์โลโก้</span>
              <select
                className="select"
                value={logo.fileName}
                onChange={(e) => updateLogo('fileName', e.target.value)}
              >
                {logos.length === 0 ? (
                  <option value={logo.fileName}>{logo.fileName || 'ยังไม่มีไฟล์โลโก้'}</option>
                ) : (
                  logos.map((l) => (
                    <option key={l.fileName} value={l.fileName}>
                      {l.fileName}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="field">
              <span className="field-label">มุมที่วางโลโก้</span>
              <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                {(
                  [
                    { val: 'top-right', label: 'ขวาบน' },
                    { val: 'top-left', label: 'ซ้ายบน' },
                    { val: 'bottom-right', label: 'ขวาล่าง' },
                    { val: 'bottom-left', label: 'ซ้ายล่าง' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.val}
                    className={logo.position === p.val ? 'active' : ''}
                    onClick={() => updateLogo('position', p.val)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <div className="field-row">
                <span className="field-label">ขนาดโลโก้ (ความกว้างบน 1080p)</span>
                <span className="field-value">{logo.widthPx} px</span>
              </div>
              <input
                type="range"
                min={40}
                max={360}
                value={logo.widthPx}
                onChange={(e) => updateLogo('widthPx', Number(e.target.value))}
                style={{ accentColor: '#38bdf8' }}
              />
            </div>

            <div className="field">
              <div className="field-row">
                <span className="field-label">ความชัด / โปร่งแสง (Opacity)</span>
                <span className="field-value">{Math.round(logo.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={logo.opacity}
                onChange={(e) => updateLogo('opacity', Number(e.target.value))}
                style={{ accentColor: '#38bdf8' }}
              />
            </div>

            <div className="field">
              <div className="field-row">
                <span className="field-label">ระยะห่างขอบซ้าย/ขวา</span>
                <span className="field-value">{logo.marginX} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={logo.marginX}
                onChange={(e) => updateLogo('marginX', Number(e.target.value))}
                style={{ accentColor: '#38bdf8' }}
              />
            </div>

            <div className="field">
              <div className="field-row">
                <span className="field-label">ระยะห่างขอบบน/ล่าง</span>
                <span className="field-value">{logo.marginY} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={logo.marginY}
                onChange={(e) => updateLogo('marginY', Number(e.target.value))}
                style={{ accentColor: '#38bdf8' }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
