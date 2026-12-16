import React, { useEffect, useRef, useState } from 'react';
import {
  Blocks,
  ChevronDown,
  Copy,
  FileDown,
  FilePlus2,
  FileText,
  Globe,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { getDesktopApi } from '../../utils/desktopBridge';
import type { StarterTemplateKind } from '../../data/seedData';

interface WindowTitleBarProps {
  onOpenExportPreflight: (preferredMethod?: 'native' | 'print') => void;
  onDirectOriginalPrint: () => void;
  onExportDocx: () => void;
  onExportAtsText: () => void;
  onOpenWebExport: () => void;
  onOpenSmartImport: () => void;
  onOpenStorageSync: (tab?: 'local' | 'cloud' | 'history') => void;
  onOpenAppTracker: () => void;
  onOpenShortcuts: () => void;
  onOpenFindReplace: () => void;
  onOpenCommandPalette: () => void;
  onExportJson: () => void;
  onImportJsonClick: () => void;
}

type MenuKey = 'file' | 'edit' | 'view' | 'tools' | 'help' | null;

export const WindowTitleBar: React.FC<WindowTitleBarProps> = ({
  onOpenExportPreflight,
  onDirectOriginalPrint,
  onExportDocx,
  onExportAtsText,
  onOpenWebExport,
  onOpenSmartImport,
  onOpenStorageSync,
  onOpenAppTracker,
  onOpenShortcuts,
  onOpenFindReplace,
  onOpenCommandPalette,
  onExportJson,
  onImportJsonClick,
}) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const viewMode = useWorkbenchStore((s) => s.viewMode);
  const leftOpen = useWorkbenchStore((s) => s.leftSidebarOpen);
  const rightOpen = useWorkbenchStore((s) => s.rightSidebarOpen);
  const printPreviewMode = useWorkbenchStore((s) => s.printPreviewMode);
  const privacyMaskMode = useWorkbenchStore((s) => s.privacyMaskMode);
  const multiSelectMode = useWorkbenchStore((s) => s.multiSelectMode);
  const past = useWorkbenchStore((s) => s.past);
  const future = useWorkbenchStore((s) => s.future);
  const localFileStatus = useWorkbenchStore((s) => s.localFileStatus);
  const sandboxMode = useWorkbenchStore((s) => s.sandboxMode);
  const enterSandboxWorkspace = useWorkbenchStore((s) => s.enterSandboxWorkspace);
  const exitSandboxWorkspace = useWorkbenchStore((s) => s.exitSandboxWorkspace);

  const selectResume = useWorkbenchStore((s) => s.selectResume);
  const createResume = useWorkbenchStore((s) => s.createResume);
  const cloneResume = useWorkbenchStore((s) => s.cloneResume);
  const renameResume = useWorkbenchStore((s) => s.renameResume);
  const deleteResume = useWorkbenchStore((s) => s.deleteResume);
  const undo = useWorkbenchStore((s) => s.undo);
  const redo = useWorkbenchStore((s) => s.redo);
  const copySelectedBlock = useWorkbenchStore((s) => s.copySelectedBlock);
  const pasteCopiedBlock = useWorkbenchStore((s) => s.pasteCopiedBlock);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const toggleLeftSidebar = useWorkbenchStore((s) => s.toggleLeftSidebar);
  const toggleRightSidebar = useWorkbenchStore((s) => s.toggleRightSidebar);
  const setInspectorTab = useWorkbenchStore((s) => s.setInspectorTab);
  const setPrintPreviewMode = useWorkbenchStore((s) => s.setPrintPreviewMode);
  const togglePrivacyMaskMode = useWorkbenchStore((s) => s.togglePrivacyMaskMode);
  const toggleMultiSelectMode = useWorkbenchStore((s) => s.toggleMultiSelectMode);
  const flushToLocalFileNow = useWorkbenchStore((s) => s.flushToLocalFileNow);
  const openExistingDesktopDataFile = useWorkbenchStore((s) => s.openExistingDesktopDataFile);
  const clearAllDemoContent = useWorkbenchStore((s) => s.clearAllDemoContent);
  const notify = useWorkbenchStore((s) => s.notify);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const desktop = getDesktopApi();

  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!desktop) return;
    void desktop.isMaximized().then(setIsMaximized);
    return desktop.onMaximizedChanged(setIsMaximized);
  }, [desktop]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setPlanOpen(false);
        setExportOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setPlanOpen(false);
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const closeAll = () => {
    setOpenMenu(null);
    setPlanOpen(false);
    setExportOpen(false);
  };

  const handleNewResume = async (template: StarterTemplateKind = 'blank') => {
    closeAll();
    const defaultTitle =
      template === 'campus'
        ? '校招简历方案'
        : template === 'experienced'
          ? '社招简历方案'
          : template === 'soe'
            ? '国企网申方案'
            : '空白简历方案';
    const name = await useDialogStore.getState().prompt({
      title: template === 'blank' ? '新建纯净空白简历' : `新建${defaultTitle}`,
      message: '全新方案不含示例个人信息，可在画布直接填写或从素材库插入内容。',
      defaultValue: defaultTitle,
      placeholder: '输入方案名称…',
      confirmLabel: '创建方案',
    });
    if (name) createResume(name, template);
  };

  const lastUndoLabel = past.length > 0 ? past[past.length - 1].label : '';
  const nextRedoLabel = future.length > 0 ? future[0].label : '';

  const menuItemCls =
    'flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent';
  const kbdCls = 'text-[11px] text-slate-400 font-normal';

  return (
    <header
      ref={barRef}
      className="no-print desktop-titlebar relative z-40 flex h-[38px] shrink-0 select-none items-center justify-between border-b border-slate-200/90 bg-[#f8fafc] px-2 text-[12px] text-slate-700"
      onDoubleClick={(e) => {
        if (desktop && (e.target as HTMLElement).closest('.desktop-no-drag') === null) {
          void desktop.toggleMaximize();
        }
      }}
    >
      {/* Left: App Icon + Classic Desktop Menu Bar */}
      <div className="desktop-no-drag flex items-center gap-0.5">
        <div
          className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white"
          title="Resume Block Studio"
        >
          <Blocks className="h-3.5 w-3.5" />
        </div>

        {(
          [
            ['file', '文件'],
            ['edit', '编辑'],
            ['view', '视图'],
            ['tools', '工具'],
            ['help', '帮助'],
          ] as Array<[Exclude<MenuKey, null>, string]>
        ).map(([key, label]) => (
          <div key={key} className="relative">
            <button
              type="button"
              className={`h-7 rounded-md px-2.5 text-[12px] font-medium transition ${
                openMenu === key
                  ? 'bg-slate-200/90 text-slate-900'
                  : 'text-slate-700 hover:bg-slate-200/60'
              }`}
              aria-expanded={openMenu === key}
              onClick={() => {
                setPlanOpen(false);
                setExportOpen(false);
                setOpenMenu((cur) => (cur === key ? null : key));
              }}
              onMouseEnter={() => {
                if (openMenu && openMenu !== key) setOpenMenu(key);
              }}
            >
              {label}
            </button>

            {openMenu === key && (
              <div className="absolute left-0 top-full z-50 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
                {key === 'file' && (
                  <>
                    <button type="button" className={menuItemCls} onClick={() => void handleNewResume('blank')}>
                      <span>新建空白简历</span>
                      <span className={kbdCls}>纯净空白</span>
                    </button>
                    <button type="button" className={menuItemCls} onClick={() => void handleNewResume('campus')}>
                      <span>从校招模板新建</span>
                    </button>
                    <button type="button" className={menuItemCls} onClick={() => void handleNewResume('experienced')}>
                      <span>从社招模板新建</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        cloneResume(activeResume.id);
                      }}
                    >
                      <span>复制当前简历方案</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        void flushToLocalFileNow().then((ok) => {
                          if (ok) notify('已立即保存至本机数据文件');
                        });
                      }}
                    >
                      <span>立即保存到本机</span>
                      <span className={kbdCls}>Ctrl+S</span>
                    </button>
                    {desktop && (
                      <>
                        <button
                          type="button"
                          className={menuItemCls}
                          onClick={() => {
                            closeAll();
                            void openExistingDesktopDataFile();
                          }}
                        >
                          <span>打开本机数据文件 (.json)…</span>
                        </button>
                        {sandboxMode ? (
                          <button
                            type="button"
                            className="flex w-full items-center justify-between gap-4 rounded-md bg-blue-50 px-2.5 py-1.5 text-left text-[12px] font-medium text-blue-700 hover:bg-blue-100"
                            onClick={() => {
                              closeAll();
                              void exitSandboxWorkspace();
                            }}
                          >
                            <span>返回我的真实简历库</span>
                            <span className="text-[11px]">退出沙盒</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={menuItemCls}
                            onClick={() => {
                              closeAll();
                              void enterSandboxWorkspace({ reset: true });
                            }}
                          >
                            <span>打开空白测试沙盒（隔离不改原稿）</span>
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenSmartImport();
                      }}
                    >
                      <span>导入文本 / Word (.docx)…</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenExportPreflight('native');
                      }}
                    >
                      <span>{desktop ? '导出高清矢量 PDF（一键另存）' : '导出高清矢量 PDF…'}</span>
                      <span className={kbdCls}>Ctrl+P</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onDirectOriginalPrint();
                      }}
                    >
                      <span>原版系统打印导出（兼容原方式）</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onExportDocx();
                      }}
                    >
                      <span>导出 Word 文档 (.docx)</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onExportAtsText();
                      }}
                    >
                      <span>导出网申纯文本 (ATS .txt)</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenWebExport();
                      }}
                    >
                      <span>导出离线网页简历 (.html)…</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onExportJson();
                      }}
                    >
                      <span>导出全量 JSON 备份</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onImportJsonClick();
                      }}
                    >
                      <span>从 JSON 备份恢复…</span>
                    </button>
                  </>
                )}

                {key === 'edit' && (
                  <>
                    <button
                      type="button"
                      disabled={past.length === 0}
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        undo();
                      }}
                    >
                      <span className="truncate">撤销{lastUndoLabel ? `：${lastUndoLabel}` : ''}</span>
                      <span className={kbdCls}>Ctrl+Z</span>
                    </button>
                    <button
                      type="button"
                      disabled={future.length === 0}
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        redo();
                      }}
                    >
                      <span className="truncate">重做{nextRedoLabel ? `：${nextRedoLabel}` : ''}</span>
                      <span className={kbdCls}>Ctrl+Y</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        copySelectedBlock();
                      }}
                    >
                      <span>复制当前选中模块</span>
                      <span className={kbdCls}>Ctrl+C</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        pasteCopiedBlock();
                      }}
                    >
                      <span>粘贴已复制模块</span>
                      <span className={kbdCls}>Ctrl+V</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenFindReplace();
                      }}
                    >
                      <span>简历内查找与替换…</span>
                      <span className={kbdCls}>Ctrl+F</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        toggleMultiSelectMode();
                      }}
                    >
                      <span>{multiSelectMode ? '退出多选拼装模式' : '开启要点多选拼装'}</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenCommandPalette();
                      }}
                    >
                      <span>打开快捷命令面板…</span>
                      <span className={kbdCls}>Ctrl+K</span>
                    </button>
                  </>
                )}

                {key === 'view' && (
                  <>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        setViewMode('editor');
                      }}
                    >
                      <span>{viewMode === 'editor' ? '✓ ' : ''}单页简历排版</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        setViewMode('library');
                      }}
                    >
                      <span>{viewMode === 'library' ? '✓ ' : ''}素材全库大视图（统一编管）</span>
                      <span className={kbdCls}>Shift+L</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        setViewMode('overview');
                      }}
                    >
                      <span>{viewMode === 'overview' ? '✓ ' : ''}多版本总览与对比</span>
                      <span className={kbdCls}>Shift+O</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        toggleLeftSidebar();
                      }}
                    >
                      <span>{leftOpen ? '收起左侧素材栏' : '展开左侧素材栏'}</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        toggleRightSidebar();
                      }}
                    >
                      <span>{rightOpen ? '收起右侧排版属性栏' : '展开右侧排版属性栏'}</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        setPrintPreviewMode(!printPreviewMode);
                      }}
                    >
                      <span>{printPreviewMode ? '退出纯净打印预览' : '纯净打印预览'}</span>
                    </button>
                    {desktop && (
                      <button
                        type="button"
                        className={menuItemCls}
                        onClick={() => {
                          closeAll();
                          void desktop.toggleFullScreen();
                        }}
                      >
                        <span>专注全屏排版</span>
                        <span className={kbdCls}>F11</span>
                      </button>
                    )}
                  </>
                )}

                {key === 'tools' && (
                  <>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        setViewMode('editor');
                        setInspectorTab('jd');
                      }}
                    >
                      <span>岗位关键词匹配（JD 分析）</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenAppTracker();
                      }}
                    >
                      <span>投递档案与冻结快照</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        togglePrivacyMaskMode();
                      }}
                    >
                      <span>{privacyMaskMode ? '✓ 隐私脱敏模式（已开启）' : '开启隐私脱敏模式'}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenStorageSync('local');
                      }}
                    >
                      <span>本机文件与云端同步设置…</span>
                    </button>
                  </>
                )}

                {key === 'help' && (
                  <>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={() => {
                        closeAll();
                        onOpenShortcuts();
                      }}
                    >
                      <span>快捷键与操作指南</span>
                      <span className={kbdCls}>?</span>
                    </button>
                    <button
                      type="button"
                      className={menuItemCls}
                      onClick={async () => {
                        closeAll();
                        const ok = await useDialogStore.getState().confirm({
                          title: '清除全部演示示例',
                          message: '将移除所有预置演示简历和演示素材，仅保留你自己的真实简历与素材（可按 Ctrl+Z 撤销）。',
                          confirmLabel: '确认清除示例',
                          danger: true,
                        });
                        if (ok) clearAllDemoContent();
                      }}
                    >
                      <span>一键清除全部演示示例</span>
                    </button>
                    {desktop && (
                      <>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          className={menuItemCls}
                          onClick={async () => {
                            closeAll();
                            const res = await desktop.checkForUpdates();
                            if (res.state === 'not-available') {
                              notify('当前已是最新版本');
                            } else if (res.state === 'error') {
                              notify(res.message || '检查更新失败', { tone: 'warn' });
                            } else {
                              notify('正在后台检查新版本…');
                            }
                          }}
                        >
                          <span>检查软件更新</span>
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Center: Active Document Switcher + Sandbox Mode Banner Pill */}
      <div className="desktop-no-drag relative mx-2 flex min-w-0 items-center justify-center gap-1.5">
        {sandboxMode && (
          <button
            type="button"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
            title="当前处于独立测试沙盒，不影响你的真实简历数据。点击立即返回主简历库。"
            onClick={() => void exitSandboxWorkspace()}
          >
            <span>测试沙盒 · 点此返回我的简历库</span>
          </button>
        )}
        <button
          type="button"
          className="flex h-7 max-w-[260px] items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold text-slate-800 transition hover:bg-slate-200/70 sm:max-w-[340px]"
          title={`切换简历方案：${activeResume?.name || ''}`}
          aria-label="切换简历方案"
          aria-expanded={planOpen}
          onClick={() => {
            setOpenMenu(null);
            setExportOpen(false);
            setPlanOpen((v) => !v);
          }}
        >
          {localFileStatus === 'saving' && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title="正在保存" />
          )}
          <span className="truncate">{activeResume?.name || '未命名简历'}</span>
          {privacyMaskMode && (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              脱敏中
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>

        {planOpen && (
          <div className="absolute left-1/2 top-full z-50 mt-1 w-80 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
            <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-slate-500">
              <span>全部简历方案（{resumes.length} 套）</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-blue-600 hover:bg-blue-50"
                onClick={() => void handleNewResume('blank')}
              >
                <Plus className="h-3 w-3" />
                新建空白
              </button>
            </div>
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {resumes.map((r) => {
                const active = r.id === activeResume?.id;
                return (
                  <div
                    key={r.id}
                    className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] transition ${
                      active
                        ? 'bg-blue-50 font-semibold text-blue-800'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        selectResume(r.id);
                        setPlanOpen(false);
                      }}
                    >
                      <div className="truncate">{r.name}</div>
                      {r.description && (
                        <div className="truncate text-[11px] font-normal text-slate-500">
                          {r.description}
                        </div>
                      )}
                    </button>
                    <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-75 group-hover:opacity-100">
                      <button
                        type="button"
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-white"
                        title="重命名"
                        aria-label="重命名简历"
                        onClick={async (e) => {
                          e.stopPropagation();
                          setPlanOpen(false);
                          const next = await useDialogStore.getState().prompt({
                            title: '重命名简历方案',
                            defaultValue: r.name,
                            placeholder: '输入新的方案名称…',
                          });
                          if (next) renameResume(r.id, next);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-white"
                        title="复制派生新方案"
                        aria-label="克隆简历"
                        onClick={(e) => {
                          e.stopPropagation();
                          cloneResume(r.id);
                          setPlanOpen(false);
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {resumes.length > 1 && (
                        <button
                          type="button"
                          className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="删除"
                          aria-label="删除简历"
                          onClick={async (e) => {
                            e.stopPropagation();
                            setPlanOpen(false);
                            const ok = await useDialogStore.getState().confirm({
                              title: '删除简历方案',
                              message: `确定删除简历方案「${r.name}」？（删除后可通过 Ctrl+Z 撤销恢复）`,
                              confirmLabel: '确认删除',
                              danger: true,
                            });
                            if (ok) deleteResume(r.id);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right: Single Primary Export Split Button + Windows 11 Caption Controls */}
      <div className="desktop-no-drag flex shrink-0 items-center gap-1.5">
        <div className="relative flex items-center">
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1.5 rounded-l-md bg-slate-900 px-3 text-[12px] font-medium text-white transition hover:bg-slate-800"
            title={desktop ? '一键导出高清矢量 PDF（支持导出前检查与原版打印方式）' : '导出高清矢量 PDF'}
            onClick={() => {
              closeAll();
              onOpenExportPreflight('native');
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>导出 PDF</span>
          </button>
          <button
            type="button"
            className="inline-flex h-7 w-6 items-center justify-center rounded-r-md border-l border-slate-700 bg-slate-900 text-white transition hover:bg-slate-800"
            title="更多导出方式（含原版系统打印、Word、纯文本、离线网页）"
            aria-label="更多导出方式"
            onClick={() => {
              setOpenMenu(null);
              setPlanOpen(false);
              setExportOpen((v) => !v);
            }}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 top-full z-50 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              {desktop && (
                <button
                  type="button"
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50"
                  onClick={() => {
                    closeAll();
                    onOpenExportPreflight('native');
                  }}
                >
                  <FileDown className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <div>
                    <div className="text-[12px] font-semibold text-slate-900">
                      一键另存矢量 PDF（桌面原生）
                    </div>
                    <div className="text-[11px] text-slate-500">
                      免调页眉页脚，直接另存清晰 A4 文件
                    </div>
                  </div>
                </button>
              )}
              <button
                type="button"
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  closeAll();
                  onDirectOriginalPrint();
                }}
              >
                <Printer className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                <div>
                  <div className="text-[12px] font-semibold text-slate-900">
                    原版系统打印导出
                  </div>
                  <div className="text-[11px] text-slate-500">
                    保留原打印对话框，支持手动微调与直连打印机
                  </div>
                </div>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  closeAll();
                  onExportDocx();
                }}
              >
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div>
                  <div className="text-[12px] font-semibold text-slate-900">
                    导出 Word 文档 (.docx)
                  </div>
                  <div className="text-[11px] text-slate-500">适合国企网申与二次 Word 微调</div>
                </div>
              </button>
              <button
                type="button"
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  closeAll();
                  onExportAtsText();
                }}
              >
                <FilePlus2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                <div>
                  <div className="text-[12px] font-semibold text-slate-900">
                    导出纯文本 (ATS .txt)
                  </div>
                  <div className="text-[11px] text-slate-500">方便直接粘贴进各大招聘网申框</div>
                </div>
              </button>
              <button
                type="button"
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  closeAll();
                  onOpenWebExport();
                }}
              >
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <div className="text-[12px] font-semibold text-slate-900">
                    导出离线网页简历 (.html)
                  </div>
                  <div className="text-[11px] text-slate-500">单文件多视角交互网页，离线可打开</div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Native Windows 11 Minimize / Maximize / Close controls */}
        {desktop && (
          <div className="ml-1 flex items-center border-l border-slate-200 pl-1">
            <button
              type="button"
              className="flex h-7 w-8 items-center justify-center rounded text-slate-600 transition hover:bg-slate-200/80"
              aria-label="最小化窗口"
              title="最小化"
              onClick={() => void desktop.minimize()}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="flex h-7 w-8 items-center justify-center rounded text-slate-600 transition hover:bg-slate-200/80"
              aria-label={isMaximized ? '向下还原窗口' : '最大化窗口'}
              title={isMaximized ? '向下还原' : '最大化'}
              onClick={() => void desktop.toggleMaximize()}
            >
              {isMaximized ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              className="flex h-7 w-8 items-center justify-center rounded text-slate-600 transition hover:bg-rose-600 hover:text-white"
              aria-label="关闭窗口"
              title="关闭"
              onClick={() => void desktop.closeWindow()}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
