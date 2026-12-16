import React from 'react';
import { Globe, Plus, Settings2, ShieldAlert } from 'lucide-react';
import type { HeaderBlock } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { maskSensitiveContact } from '../../utils/pdfExport';
import { InlineRichText } from './InlineRichText';

interface HeaderBlockViewProps {
  header: HeaderBlock;
  readOnly?: boolean;
}

export const HeaderBlockView: React.FC<HeaderBlockViewProps> = ({
  header,
  readOnly = false,
}) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const hoveredBlockId = useWorkbenchStore((s) => s.hoveredBlockId);
  const privacyMaskMode = useWorkbenchStore((s) => s.privacyMaskMode);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setHoveredBlockId = useWorkbenchStore((s) => s.setHoveredBlockId);
  const updateHeader = useWorkbenchStore((s) => s.updateHeader);
  const updateHeaderMeta = useWorkbenchStore((s) => s.updateHeaderMeta);
  const addHeaderMeta = useWorkbenchStore((s) => s.addHeaderMeta);

  const blockKey = '__header__';
  const isSelected = selection?.kind === 'header';
  const isHovered = hoveredBlockId === blockKey;
  const isChromeActive = !readOnly && (hoveredBlockId ? isHovered : isSelected);
  const visibleMeta = header.metaItems.filter((m) => !m.hidden);

  return (
    <div
      className={`canvas-block-shell flip-chrome-bottom resume-header ${
        isSelected ? 'is-selected' : ''
      } ${isHovered ? 'is-hovered' : ''} ${isChromeActive ? 'is-chrome-active' : ''}`}
      onMouseOver={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId !== blockKey) setHoveredBlockId(blockKey);
      }}
      onMouseLeave={() => {
        if (!readOnly && hoveredBlockId === blockKey) setHoveredBlockId(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!readOnly) setSelection({ kind: 'header' });
      }}
    >
      {isChromeActive && (
        <div className="hover-action-bar">
          <button
            type="button"
            title="编辑顶部信息"
            onClick={(e) => {
              e.stopPropagation();
              setSelection({ kind: 'header' }, true);
            }}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>个人信息</span>
          </button>
          <button
            type="button"
            title={header.showHomepage ? '隐藏个人主页行' : '显示个人主页行'}
            onClick={(e) => {
              e.stopPropagation();
              updateHeader({ showHomepage: !header.showHomepage });
            }}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{header.showHomepage ? '隐藏主页' : '显示主页'}</span>
          </button>
          <button
            type="button"
            title="新增一项头部信息"
            onClick={(e) => {
              e.stopPropagation();
              addHeaderMeta('新信息');
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>加项</span>
          </button>
        </div>
      )}

      <div className="resume-header-name">
        <InlineRichText
          html={header.name}
          plainTextOnly
          readOnly={readOnly}
          placeholder="点击填写姓名"
          onChange={(val) => updateHeader({ name: val }, 'header:name')}
        />
      </div>

      {header.showHomepage && (
        <div className="resume-header-homepage">
          <InlineRichText
            html={header.homepageLabel}
            plainTextOnly
            readOnly={readOnly}
            placeholder="个人主页:"
            onChange={(val) => updateHeader({ homepageLabel: val }, 'header:hp_label')}
          />{' '}
          {readOnly || privacyMaskMode ? (
            <a
              href={privacyMaskMode ? undefined : header.homepageUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {privacyMaskMode
                ? maskSensitiveContact(header.homepageUrl)
                : header.homepageUrl}
            </a>
          ) : (
            <InlineRichText
              html={header.homepageUrl}
              plainTextOnly
              readOnly={readOnly}
              placeholder="https://..."
              onChange={(val) => updateHeader({ homepageUrl: val }, 'header:hp_url')}
            />
          )}
        </div>
      )}

      <div className="resume-header-meta">
        {visibleMeta.map((item, idx) => {
          const maskedText = privacyMaskMode ? maskSensitiveContact(item.text) : item.text;
          const isMaskedItem = privacyMaskMode && maskedText !== item.text;
          return (
            <React.Fragment key={item.id}>
              {idx > 0 && <span className="resume-header-meta-sep">|</span>}
              {isMaskedItem ? (
                <span
                  title="当前处于一键隐私脱敏模式（未修改原始联系方式，退出脱敏即可恢复编辑）"
                  className="rounded bg-amber-100/80 px-1 text-slate-800 print:bg-transparent print:px-0"
                >
                  {maskedText}
                </span>
              ) : (
                <InlineRichText
                  html={item.text}
                  plainTextOnly
                  readOnly={readOnly}
                  placeholder="信息项"
                  onChange={(val) => updateHeaderMeta(item.id, val)}
                />
              )}
            </React.Fragment>
          );
        })}
        {privacyMaskMode && !readOnly && (
          <span className="no-print ml-2 inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0 text-[9.5px] font-semibold text-amber-800">
            <ShieldAlert className="h-2.5 w-2.5" /> 脱敏预览/打印生效中
          </span>
        )}
      </div>
    </div>
  );
};
