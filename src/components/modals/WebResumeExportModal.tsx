import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  Settings2,
  ShieldCheck,
  Smartphone,
  Wand2,
  X,
} from 'lucide-react';
import type { WebResumeExportConfig, WebResumePerspectiveConfig } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { generateInteractiveWebResumeHtml } from '../../utils/webResumeExporter';
import { getDesktopApi } from '../../utils/desktopBridge';

interface WebResumeExportModalProps {
  onClose: () => void;
}

function defaultSlugForResume(name: string, idx: number, used: Set<string>): string {
  let base = `view-${idx + 1}`;
  if (/销售.*1|详版/.test(name)) base = 'sales';
  else if (/销售.*2|紧凑/.test(name)) base = 'sales-compact';
  else if (/营销|综合/.test(name)) base = 'marketing';
  else if (/政企|售前|低空/.test(name)) base = 'presales';
  else if (/产品/.test(name)) base = 'pm';
  else if (/技术|研发|开发/.test(name)) base = 'tech';

  let slug = base;
  let n = 2;
  while (used.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  used.add(slug);
  return slug;
}

export const WebResumeExportModal: React.FC<WebResumeExportModalProps> = ({ onClose }) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const savedConfig = useWorkbenchStore((s) => s.webExportConfig);
  const setWebExportConfig = useWorkbenchStore((s) => s.setWebExportConfig);
  const notify = useWorkbenchStore((s) => s.notify);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const isDesktop = Boolean(getDesktopApi());

  // Reconcile persisted perspectives with current resumes; default-select ALL resumes (enabled: true)
  const [perspectives, setPerspectives] = useState<WebResumePerspectiveConfig[]>(() => {
    const savedMap = new Map(
      (savedConfig?.perspectives || []).map((p) => [p.resumeId, p])
    );
    const used = new Set<string>();
    // Reserve saved slugs first so newly added resumes don't collide with saved slugs
    for (const r of resumes) {
      const saved = savedMap.get(r.id);
      if (saved?.slug) used.add(saved.slug);
    }

    return resumes.map((r, idx) => {
      const saved = savedMap.get(r.id);
      if (saved) {
        return {
          resumeId: r.id,
          enabled: saved.enabled,
          tabLabel: saved.tabLabel || r.name.slice(0, 16),
          slug: saved.slug || defaultSlugForResume(r.name, idx, used),
        };
      }
      return {
        resumeId: r.id,
        enabled: true,
        tabLabel: r.name.slice(0, 16),
        slug: defaultSlugForResume(r.name, idx, used),
      };
    });
  });

  // Mobile (< lg) responsive tab fallback; wide screens render side-by-side split layout
  const [mobileTab, setMobileTab] = useState<'config' | 'preview'>('config');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const [pageTitle, setPageTitle] = useState(
    savedConfig?.pageTitle ?? `${activeResume?.header.name || '个人'} · 交互式网页简历`
  );
  const [homeUrl, setHomeUrl] = useState(
    savedConfig?.homeUrl ?? (activeResume?.header.homepageUrl || '')
  );
  const [homeLabel, setHomeLabel] = useState(savedConfig?.homeLabel ?? '返回个人主页');
  const [defaultSlug, setDefaultSlug] = useState(
    savedConfig?.defaultSlug || perspectives.find((p) => p.enabled)?.slug || perspectives[0]?.slug || 'default'
  );
  // Default maskPhone: false so HR can actually call candidate unless user opts in (#163)
  const [maskPhone, setMaskPhone] = useState(savedConfig?.maskPhone ?? false);
  const [enableDarkMode, setEnableDarkMode] = useState(savedConfig?.enableDarkMode ?? true);
  const [enableSkillHighlight, setEnableSkillHighlight] = useState(
    savedConfig?.enableSkillHighlight ?? true
  );
  const [enablePdfDownload, setEnablePdfDownload] = useState(
    savedConfig?.enablePdfDownload ?? true
  );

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

  const enabledList = useMemo(
    () => perspectives.filter((p) => p.enabled),
    [perspectives]
  );

  // Real-time ?view=slug uniqueness & charset validation
  const slugValidation = useMemo(() => {
    const counts = new Map<string, number>();
    const invalidIds = new Set<string>();
    const duplicateSlugs = new Set<string>();

    for (const p of enabledList) {
      const s = p.slug.trim();
      if (!s || !/^[a-zA-Z0-9_-]+$/.test(s)) {
        invalidIds.add(p.resumeId);
        continue;
      }
      const next = (counts.get(s) || 0) + 1;
      counts.set(s, next);
      if (next > 1) duplicateSlugs.add(s);
    }

    return {
      invalidIds,
      duplicateSlugs,
      hasError: invalidIds.size > 0 || duplicateSlugs.size > 0,
    };
  }, [enabledList]);

  const deduplicateSlugs = () => {
    const used = new Set<string>();
    setPerspectives((prev) =>
      prev.map((row, idx) => {
        const cleanBase =
          row.slug.trim().replace(/[^a-zA-Z0-9_-]/g, '') || `view-${idx + 1}`;
        let nextSlug = cleanBase;
        let n = 2;
        while (used.has(nextSlug)) {
          nextSlug = `${cleanBase}-${n}`;
          n += 1;
        }
        used.add(nextSlug);
        return { ...row, slug: nextSlug };
      })
    );
    notify('已自动去重所有视角 ?view=slug 参数');
  };

  const config = useMemo<WebResumeExportConfig>(
    () => ({
      pageTitle,
      homeUrl,
      homeLabel,
      defaultSlug: enabledList.some((p) => p.slug === defaultSlug)
        ? defaultSlug
        : enabledList[0]?.slug || 'default',
      maskPhone,
      enableDarkMode,
      enableSkillHighlight,
      enablePdfDownload,
      perspectives,
    }),
    [
      pageTitle,
      homeUrl,
      homeLabel,
      defaultSlug,
      enabledList,
      maskPhone,
      enableDarkMode,
      enableSkillHighlight,
      enablePdfDownload,
      perspectives,
    ]
  );

  // Persist user configuration changes to workbench store
  const lastSavedJsonRef = useRef<string>(JSON.stringify(savedConfig || null));
  const isInitialMountRef = useRef(true);
  useEffect(() => {
    const serialized = JSON.stringify(config);
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      // Persist defaults once if store had no saved config yet only when user edits or exports;
      // update baseline ref so we don't trigger unnecessary disk saves just by opening the modal.
      if (!savedConfig) {
        lastSavedJsonRef.current = serialized;
        return;
      }
    }
    if (serialized !== lastSavedJsonRef.current) {
      lastSavedJsonRef.current = serialized;
      setWebExportConfig(config);
    }
  }, [config, savedConfig, setWebExportConfig]);

  const canExport = enabledList.length > 0 && !slugValidation.hasError;

  // Live HTML generation with gentle 120ms debounce for silky iframe updates during typing
  const [liveHtml, setLiveHtml] = useState<string>(() =>
    canExport ? generateInteractiveWebResumeHtml(resumes, config) : ''
  );

  useEffect(() => {
    if (!canExport) {
      setLiveHtml('');
      return;
    }
    const timer = setTimeout(() => {
      setLiveHtml(generateInteractiveWebResumeHtml(resumes, config));
    }, 120);
    return () => clearTimeout(timer);
  }, [canExport, resumes, config]);

  const handlePreviewNewTab = () => {
    if (!canExport) return;
    setWebExportConfig(config);
    const html = generateInteractiveWebResumeHtml(resumes, config);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (!win) {
      setMobileTab('preview');
      notify('当前窗口拦截了新标签页弹窗，请在右侧内嵌预览中直接体验');
      return;
    }
    notify('已在新标签页打开可交互网页简历实时预览');
  };

  const handleDownloadHtml = async () => {
    if (!canExport) return;
    setWebExportConfig(config);
    const html = generateInteractiveWebResumeHtml(resumes, config);
    const defaultFileName = `${activeResume?.header.name || 'resume'}-interactive.html`;
    const desktop = getDesktopApi();
    if (desktop) {
      const res = await desktop.saveFileDialog({
        defaultFileName,
        filters: [{ name: '单文件网页简历', extensions: ['html'] }],
        contentText: html,
      });
      if (res.canceled) return;
      if (res.ok) {
        notify(`已保存离线单文件网页简历：${res.filePath || defaultFileName}`);
      } else {
        notify(`保存失败：${res.error || '请重试'}`, { tone: 'error' });
      }
      return;
    }

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultFileName;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出离线单文件 HTML 网页简历（零依赖，双击即可在任意浏览器交互阅读）');
  };

  const updateRow = (idx: number, patch: Partial<WebResumePerspectiveConfig>) => {
    setPerspectives((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const selectAllPerspectives = () => {
    setPerspectives((prev) => prev.map((row) => ({ ...row, enabled: true })));
  };

  const selectOnlyActivePerspective = () => {
    setPerspectives((prev) =>
      prev.map((row) => ({ ...row, enabled: row.resumeId === activeResume?.id }))
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="web-export-title"
      onClick={onClose}
    >
      <div
        className="flex h-[90vh] max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl xl:max-w-[1280px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 text-blue-600" />
            <div>
              <h3 id="web-export-title" className="text-sm font-bold text-slate-900">
                导出离线单文件交互式网页简历 (HTML)
              </h3>
              <p className="text-[11px] text-slate-500">
                左侧修改配置、右侧实时预览桌面/手机效果 · 1:1 同步字体配色与打印边距 · 零依赖断网运行
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Small-screen tab fallback (hidden on lg+ where side-by-side split is active) */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold lg:hidden">
              <button
                type="button"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  mobileTab === 'config'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setMobileTab('config')}
              >
                <Settings2 className="h-3.5 w-3.5" /> 导出配置
              </button>
              <button
                type="button"
                disabled={!canExport}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition disabled:opacity-40 ${
                  mobileTab === 'preview'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                onClick={() => setMobileTab('preview')}
              >
                <Eye className="h-3.5 w-3.5" /> 实时预览
              </button>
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
        </div>

        {/* Body: Side-by-side Split on Wide Screens, Responsive Tab Fallback on Small Screens */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[430px_1fr] xl:grid-cols-[460px_1fr]">
          {/* Left Pane: Configuration */}
          <div
            className={`${
              mobileTab === 'config' ? 'flex' : 'hidden'
            } min-h-0 flex-col border-slate-200 bg-white lg:flex lg:border-r`}
          >
            <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {/* 1. Perspective Multi-Select (All resumes default-enabled) */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-slate-800">
                    1. 打包岗位视角（已选 {enabledList.length}/{resumes.length} 套）
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      className="text-blue-600 hover:underline"
                      onClick={selectAllPerspectives}
                    >
                      全选
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      className="text-slate-500 hover:text-slate-800 hover:underline"
                      onClick={selectOnlyActivePerspective}
                    >
                      仅选当前
                    </button>
                  </div>
                </div>

                {slugValidation.hasError && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                      存在为空、非法字符或重复的 ?view=slug
                    </span>
                    <button
                      type="button"
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-rose-700"
                      onClick={deduplicateSlugs}
                    >
                      <Wand2 className="h-3 w-3" /> 一键去重
                    </button>
                  </div>
                )}

                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2">
                  {perspectives.map((row, idx) => {
                    const doc = resumes.find((r) => r.id === row.resumeId);
                    if (!doc) return null;
                    const isBadSlug =
                      row.enabled &&
                      (slugValidation.invalidIds.has(row.resumeId) ||
                        slugValidation.duplicateSlugs.has(row.slug.trim()));
                    return (
                      <div
                        key={row.resumeId}
                        className={`space-y-1.5 rounded-md border bg-white p-2 ${
                          isBadSlug ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex min-w-0 cursor-pointer items-center gap-1.5 font-medium text-slate-800">
                            <input
                              type="checkbox"
                              checked={row.enabled}
                              onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                              className="h-3.5 w-3.5 shrink-0 accent-blue-600"
                            />
                            <span className="truncate" title={doc.name}>
                              {doc.name}
                            </span>
                          </label>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="text-[10px] text-slate-400">?view=</span>
                            <input
                              type="text"
                              value={row.slug}
                              disabled={!row.enabled}
                              aria-label={`${doc.name} 的 URL 参数`}
                              onChange={(e) =>
                                updateRow(idx, {
                                  slug: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                                })
                              }
                              className={`w-24 rounded border px-1.5 py-0.5 font-mono text-[10.5px] disabled:opacity-40 ${
                                isBadSlug
                                  ? 'border-rose-500 text-rose-700 focus:outline-none'
                                  : 'border-slate-200'
                              }`}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pl-5">
                          <span className="shrink-0 text-[10.5px] text-slate-400">标签名</span>
                          <input
                            type="text"
                            value={row.tabLabel}
                            disabled={!row.enabled}
                            aria-label={`${doc.name} 的访客可见视角名`}
                            onChange={(e) => updateRow(idx, { tabLabel: e.target.value })}
                            placeholder="访客可见视角名"
                            className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] disabled:opacity-40"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {enabledList.length > 0 && (
                  <div className="mt-2 flex items-center gap-2 text-[11px]">
                    <span className="shrink-0 text-slate-600">默认首屏视角：</span>
                    <select
                      value={config.defaultSlug}
                      onChange={(e) => setDefaultSlug(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1"
                    >
                      {enabledList.map((p) => (
                        <option key={p.resumeId} value={p.slug}>
                          {p.tabLabel} (?view={p.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 2. Page Meta & Optional Back Link */}
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div className="font-bold text-slate-800">2. 页面标题与导航信息</div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">
                    网页标题 (&lt;title&gt;)
                  </label>
                  <input
                    type="text"
                    value={pageTitle}
                    onChange={(e) => setPageTitle(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">
                      左上角返回链接（留空隐藏）
                    </label>
                    <input
                      type="url"
                      value={homeUrl}
                      onChange={(e) => setHomeUrl(e.target.value)}
                      placeholder="https://...（可选）"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">返回按钮文字</label>
                    <input
                      type="text"
                      value={homeLabel}
                      onChange={(e) => setHomeLabel(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Privacy & Interactive Toggles */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="font-bold text-slate-800">3. 隐私与交互增强选项</div>

                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition ${
                    maskPhone
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={maskPhone}
                    onChange={(e) => setMaskPhone(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                  />
                  <div>
                    <div className="inline-flex items-center gap-1 font-bold text-slate-900">
                      <ShieldCheck
                        className={`h-3.5 w-3.5 ${
                          maskPhone ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      手机号在线轻脱敏
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                      默认关闭（完整保留真实手机号以便 HR 直接拨打）；公开托管至个人网站时可勾选以隐藏中间 4 位防爬虫
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5 hover:bg-slate-50/70">
                  <input
                    type="checkbox"
                    checked={enableSkillHighlight}
                    onChange={(e) => setEnableSkillHighlight(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">通用技能标签点击高亮经历</div>
                    <p className="mt-0.5 text-[10.5px] text-slate-500">
                      自动抽取技能关键词，访客点击即可在页面高亮对应佐证经历
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50/70">
                  <span className="font-semibold text-slate-800">支持浅色 / 暗夜模式切换</span>
                  <input
                    type="checkbox"
                    checked={enableDarkMode}
                    onChange={(e) => setEnableDarkMode(e.target.checked)}
                    className="h-3.5 w-3.5 accent-blue-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50/70">
                  <span className="font-semibold text-slate-800">内嵌「打印 / 下载当前视角 PDF」按钮</span>
                  <input
                    type="checkbox"
                    checked={enablePdfDownload}
                    onChange={(e) => setEnablePdfDownload(e.target.checked)}
                    className="h-3.5 w-3.5 accent-blue-600"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right Pane: Live Interactive Sandbox Preview */}
          <div
            className={`${
              mobileTab === 'preview' ? 'flex' : 'hidden'
            } min-h-0 flex-1 flex-col overflow-hidden bg-slate-200/80 lg:flex`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
              <span className="text-[11px] font-medium text-slate-600">
                实时交互预览（支持点击顶部视角、暗夜切换、技能高亮）
              </span>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 transition ${
                    previewDevice === 'desktop'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  <Monitor className="h-3.5 w-3.5" /> 桌面视图
                </button>
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 transition ${
                    previewDevice === 'mobile'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  <Smartphone className="h-3.5 w-3.5" /> 手机 (390px)
                </button>
              </div>
            </div>

            <div className="studio-scroll flex flex-1 justify-center overflow-auto p-3 sm:p-4">
              {canExport ? (
                <iframe
                  title="交互式网页简历实时预览"
                  srcDoc={liveHtml}
                  className={`h-full min-h-[420px] rounded-lg border border-slate-300 bg-white shadow-xl transition-all duration-200 ${
                    previewDevice === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
                  }`}
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/80 p-8 text-center text-xs text-slate-500">
                  <AlertTriangle className="mb-2 h-7 w-7 text-amber-500" />
                  <p className="font-semibold text-slate-700">
                    {enabledList.length === 0
                      ? '请至少在左侧勾选 1 套简历方案'
                      : '请先修复左侧重复或非法的 ?view=slug 参数'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <span className="text-[11px] text-slate-500">
            单文件离线 HTML · 导出配置自动记忆 · 断网可用 · 手机微信打开自适应
          </span>
          <div className="flex items-center gap-2">
            {!isDesktop && (
              <button
                type="button"
                disabled={!canExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                onClick={handlePreviewNewTab}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                新标签页打开
              </button>
            )}
            <button
              type="button"
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              onClick={() => void handleDownloadHtml()}
            >
              <Download className="h-3.5 w-3.5" />
              {isDesktop ? '保存离线 HTML 文件' : '下载离线 HTML'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
