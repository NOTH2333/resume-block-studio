import React, { useEffect } from 'react';
import { Keyboard, Printer, ShieldCheck, X } from 'lucide-react';

interface ShortcutHelpModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; desc: string }>;
}> = [
  {
    title: '画布编辑与历史',
    items: [
      { keys: ['Ctrl', 'Z'], desc: '撤销上一步（支持正文、拖拽、样式滑块、跨简历合并）' },
      { keys: ['Ctrl', 'Shift', 'Z'], desc: '重做操作（也支持 Ctrl + Y）' },
      { keys: ['Ctrl', 'B / I / U'], desc: '行内编辑时加粗 / 斜体 / 下划线；拖选文字自动呼出富文本浮条' },
      { keys: ['Ctrl', 'Click'], desc: '多选 L1 原子积木，用于拼装合并为一张 L2 组合卡' },
      { keys: ['Esc'], desc: '关闭当前弹窗 / 退出纯净打印预览 / 退出鸟瞰模式' },
    ],
  },
  {
    title: '积木变体与多版本鸟瞰',
    items: [
      { keys: ['Alt', '← / →'], desc: '选中任意积木后，原地快速切换同族变体（老虎机）' },
      { keys: ['Shift', 'O'], desc: '一键切换「单页精排 ↔ Figma 多版本鸟瞰画布」' },
      { keys: ['Space', '拖拽'], desc: '在鸟瞰画布中按住空格拖拽平移，Ctrl + 滚轮缩放' },
      { keys: ['Shift', '跨简历拖'], desc: '鸟瞰画布跨简历拖积木时按住 Shift 为剪切移动（默认为复制）' },
    ],
  },
];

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
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Keyboard className="h-4 w-4 text-blue-600" />
            快捷键与高频操作速查卡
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

        <div className="space-y-4 p-5 text-xs">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-2 font-bold text-slate-800">{group.title}</div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                {group.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded bg-white px-2.5 py-1.5"
                  >
                    <span className="text-slate-600">{item.desc}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, ki) => (
                        <React.Fragment key={k}>
                          {ki > 0 && <span className="text-slate-400">+</span>}
                          <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-800 shadow-2xs">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-[11px] leading-relaxed text-blue-900">
            <div className="mb-1 flex items-center gap-1.5 font-bold">
              <Printer className="h-3.5 w-3.5 text-blue-600" />
              高清矢量 PDF 打印推荐设置
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-blue-800">
              <li>目标打印机选 <strong>另存为 PDF</strong>，边距保持 <strong>默认</strong>（工作台已通过 @page 注入精确毫米边距）</li>
              <li>取消勾选 <strong>页眉和页脚</strong>，勾选 <strong>背景图形</strong>（保留高亮与分隔线）</li>
              <li>如需发群请人修改简历，可先开启顶栏 <strong>🕵️ 隐私脱敏模式</strong> 再导出</li>
            </ul>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              全部简历编辑默认本机离线运行，零上传
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-blue-600"
            >
              知道了
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
