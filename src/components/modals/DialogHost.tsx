import React, { useEffect, useState } from 'react';
import { AlertTriangle, FolderPlus, HelpCircle, Pencil, X } from 'lucide-react';
import { useDialogStore } from '../../store/useDialogStore';

export const DialogHost: React.FC = () => {
  const current = useDialogStore((s) => s.current);
  const dismiss = useDialogStore((s) => s.dismiss);

  const [inputValue, setInputValue] = useState('');
  const [hideHeader, setHideHeader] = useState(false);

  useEffect(() => {
    if (!current) return;
    if (current.mode === 'prompt') {
      setInputValue(current.defaultValue ?? '');
    } else if (current.mode === 'group-card') {
      setInputValue(current.defaultTitle ?? '核心亮点组合卡');
      setHideHeader(false);
    }
  }, [current]);

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [current, dismiss]);

  if (!current) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (current.mode === 'confirm') {
      current.resolve(true);
    } else if (current.mode === 'prompt') {
      current.resolve(inputValue.trim());
    } else if (current.mode === 'group-card') {
      current.resolve({
        title: inputValue.trim() || '自定义组合卡',
        hideHeader,
      });
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={dismiss}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            {current.mode === 'confirm' ? (
              current.danger ? (
                <AlertTriangle className="h-4 w-4 text-red-500" />
              ) : (
                <HelpCircle className="h-4 w-4 text-blue-600" />
              )
            ) : current.mode === 'group-card' ? (
              <FolderPlus className="h-4 w-4 text-blue-600" />
            ) : (
              <Pencil className="h-4 w-4 text-blue-600" />
            )}
            <span>{current.mode === 'group-card' ? '合并为经历组合卡 (L2)' : current.title}</span>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={dismiss}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 p-4 text-xs">
          {current.mode === 'confirm' && (
            <p className="leading-relaxed text-slate-600">{current.message}</p>
          )}

          {current.mode === 'prompt' && (
            <>
              {current.message && (
                <p className="leading-relaxed text-slate-600">{current.message}</p>
              )}
              <input
                type="text"
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={current.placeholder || '请输入内容...'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </>
          )}

          {current.mode === 'group-card' && (
            <>
              <p className="text-slate-600">
                即将把已勾选的 <strong className="text-blue-700">{current.count}</strong> 块 L1
                原子积木合并为一张独立的 L2 组合卡：
              </p>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  组合卡标题（机构 / 项目名）
                </label>
                <input
                  type="text"
                  autoFocus
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="如：核心亮点组合卡"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={hideHeader}
                  onChange={(e) => setHideHeader(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                />
                <span>
                  <strong className="text-slate-900">隐藏机构/时间抬头作为纯组合卡</strong>
                  <span className="mt-0.5 block text-[10.5px] text-slate-500">
                    适合技能汇总、亮点合集等无需显示“公司 · 岗位 · 时间”的卡片容器
                  </span>
                </span>
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={dismiss}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
            >
              {current.mode !== 'group-card' && current.cancelLabel ? current.cancelLabel : '取消'}
            </button>
            <button
              type="submit"
              autoFocus={current.mode === 'confirm'}
              className={`rounded-lg px-4 py-1.5 font-semibold text-white transition ${
                current.mode === 'confirm' && current.danger
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-slate-900 hover:bg-blue-600'
              }`}
            >
              {current.mode === 'group-card'
                ? '确认合并'
                : current.confirmLabel || (current.mode === 'confirm' ? '确认' : '保存')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
