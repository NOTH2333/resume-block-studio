import React, { useEffect } from 'react';
import { Keyboard, ShieldCheck, Sparkles, X } from 'lucide-react';

interface ShortcutHelpModalProps {
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  altKeys?: string[];
  desc: string;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: ShortcutItem[];
}> = [
  {
    title: '文件保存、导出与检索',
    items: [
      { keys: ['Ctrl', 'S'], desc: '立即保存到本机磁盘（并生成安全快照）' },
      { keys: ['Ctrl', 'P'], altKeys: ['Ctrl', 'E'], desc: '导出高清矢量 PDF（含导出前检查）' },
      { keys: ['Ctrl', 'K'], desc: '打开快捷命令面板' },
      { keys: ['Ctrl', 'F'], desc: '简历内查找与替换' },
    ],
  },
  {
    title: '模块编辑与版本切换',
    items: [
      { keys: ['Ctrl', 'Z'], altKeys: ['Ctrl', 'Y'], desc: '撤销与重做（按简历方案独立隔离）' },
      { keys: ['Ctrl', 'C'], altKeys: ['Ctrl', 'V'], desc: '跨方案复制 / 粘贴选中模块' },
      { keys: ['Delete'], desc: '删除当前选中模块' },
      { keys: ['Alt', '←'], altKeys: ['Alt', '→'], desc: '切换同一经历的不同版本' },
      { keys: ['右键点击模块'], desc: '打开桌面快捷操作菜单（复制、隐藏、入库等）' },
      { keys: ['Ctrl', 'B / I / U'], desc: '正文编辑时快速加粗 / 斜体 / 下划线' },
    ],
  },
  {
    title: '视图切换与画布导航',
    items: [
      { keys: ['Shift', 'L'], desc: '展开 / 关闭素材全库大视图' },
      { keys: ['Shift', 'O'], desc: '切换多版本总览与差异对比画布' },
      { keys: ['Ctrl', '滚轮'], desc: '平滑缩放 A4 编辑画布与总览画布' },
      { keys: ['F11'], desc: '专注全屏排版模式' },
      { keys: ['Esc'], desc: '关闭弹窗 / 退出总览或全库视图' },
    ],
  },
];

const renderKeyCombo = (combo: string[]) => (
  <span className="inline-flex items-center gap-1">
    {combo.map((k, idx) => (
      <React.Fragment key={`${k}_${idx}`}>
        {idx > 0 && <span className="text-[10px] text-slate-400">+</span>}
        <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-800 shadow-2xs">
          {k}
        </kbd>
      </React.Fragment>
    ))}
  </span>
);

export const ShortcutHelpModal: React.FC<ShortcutHelpModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-help-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-blue-600" />
            <div>
              <h3 id="shortcut-help-title" className="text-sm font-bold text-slate-900">
                快捷键与桌面排版指南
              </h3>
              <p className="text-[11px] text-slate-500">
                Resume Block Studio 桌面工作台高频快捷键速查
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-2 font-bold text-slate-800">{group.title}</div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                {group.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white px-3 py-1.5"
                  >
                    <span className="text-slate-700">{item.desc}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {renderKeyCombo(item.keys)}
                      {item.altKeys && (
                        <>
                          <span className="text-[10.5px] text-slate-400">/</span>
                          {renderKeyCombo(item.altKeys)}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Desktop Workflow Tips */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-[11px] leading-relaxed text-blue-950">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-blue-900">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              高效排版提示
            </div>
            <ul className="list-disc space-y-1 pl-4 text-blue-900/90">
              <li>
                导出前可通过 <strong>Ctrl+P / Ctrl+E</strong> 打开导出前检查面板，核对页数、边距与隐私脱敏后一键生成高清矢量 PDF。
              </li>
              <li>
                在多版本总览画布（<strong>Shift+O</strong>）中，正文支持自由划词复制，拖动模块左侧手柄或点击快捷迁移按钮即可跨方案复制或移动。
              </li>
              <li>
                对任意简历模块<strong>右键点击</strong>可呼出快捷菜单，支持原地切换同经历不同版本、存入素材库或单独隐藏。
              </li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            本地离线运行 · 实时原子落盘并自动保留历史快照
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
};
