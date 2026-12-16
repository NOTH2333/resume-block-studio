import React, { useEffect, useMemo, useState } from 'react';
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
  const notify = useWorkbenchStore((s) => s.notify);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];

  // No 6-resume cap: expose ALL resumes in the workspace
  const [perspectives, setPerspectives] = useState<WebResumePerspectiveConfig[]>(() => {
    const used = new Set<string>();
    return resumes.map((r, idx) => ({
      resumeId: r.id,
      enabled: idx < 4,
      tabLabel: r.name.slice(0, 16),
      slug: defaultSlugForResume(r.name, idx, used),
    }));
  });

  const [activeTab, setActiveTab] = useState<'config' | 'preview'>('config');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const [pageTitle, setPageTitle] = useState(
    `${activeResume?.header.name || '个人'} · 交互式网页简历`
  );
  const [homeUrl, setHomeUrl] = useState(activeResume?.header.homepageUrl || '');
  const [homeLabel, setHomeLabel] = useState('返回个人主页');
  const [defaultSlug, setDefaultSlug] = useState(perspectives[0]?.slug || 'sales');
  const [maskPhone, setMaskPhone] = useState(true);
  const [enableDarkMode, setEnableDarkMode] = useState(true);
  const [enableSkillHighlight, setEnableSkillHighlight] = useState(true);
  const [enablePdfDownload, setEnablePdfDownload] = useState(true);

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

  const generatedHtml = useMemo(() => {
    if (activeTab !== 'preview' || enabledList.length === 0 || slugValidation.hasError) {
      return '';
    }
    return generateInteractiveWebResumeHtml(resumes, config);
  }, [activeTab, resumes, config, enabledList.length, slugValidation.hasError]);

  const handlePreviewNewTab = () => {
    if (slugValidation.hasError) return;
    const html = generateInteractiveWebResumeHtml(resumes, config);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (!win) {
      setActiveTab('preview');
      notify('浏览器拦截了新标签页弹窗，已自动切换至内嵌实时预览');
      return;
    }
    notify('已在新标签页打开可交互网页简历实时预览');
  };

  const handleDownloadHtml = () => {
    if (slugValidation.hasError) return;
    const html = generateInteractiveWebResumeHtml(resumes, config);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeResume?.header.name || 'resume'}-interactive.html`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出离线单文件 HTML 网页简历（零依赖，双击即可在任意浏览器交互阅读）');
  };

  const updateRow = (idx: number, patch: Partial<WebResumePerspectiveConfig>) => {
    setPerspectives((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const canExport = enabledList.length > 0 && !slugValidation.hasError;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl transition-all ${
          activeTab === 'preview' ? 'max-w-5xl' : 'max-w-2xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                导出离线单文件交互式网页简历 (HTML)
              </h3>
              <p className="text-[11px] text-slate-500">
                1:1 同步字体/强调色/双栏比例与打印边距 · 零依赖断网运行
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  activeTab === 'config'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setActiveTab('config')}
              >
                <Settings2 className="h-3.5 w-3.5" /> 导出配置
              </button>
              <button
                type="button"
                disabled={!canExport}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition disabled:opacity-40 ${
                  activeTab === 'preview'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                onClick={() => setActiveTab('preview')}
              >
                <Eye className="h-3.5 w-3.5" /> 内嵌实时预览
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

        {/* Body */}
        {activeTab === 'preview' ? (
          <div className="flex flex-1 flex-col overflow-hidden bg-slate-200/80">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 text-xs">
              <span className="text-[11px] text-slate-600">
                实时沙盒预览（可直接点击顶部视角切换、暗夜模式、技能标签高亮）
              </span>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                    previewDevice === 'desktop'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  <Monitor className="h-3.5 w-3.5" /> 桌面视图
                </button>
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                    previewDevice === 'mobile'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  <Smartphone className="h-3.5 w-3.5" /> 手机视图 (390px)
                </button>
              </div>
            </div>
            <div className="flex flex-1 justify-center overflow-auto p-4">
              <iframe
                title="交互式网页简历实时预览"
                srcDoc={generatedHtml}
                className={`h-[66vh] rounded-lg border border-slate-300 bg-white shadow-xl transition-all ${
                  previewDevice === 'mobile' ? 'w-[390px]' : 'w-full'
                }`}
              />
            </div>
          </div>
        ) : (
          <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5 text-xs">
            {/* 1. Perspective Multi-Select (All resumes, no cap) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-bold text-slate-800">
                  1. 勾选打包进网页的岗位视角（全部 {resumes.length} 套可选，支持{' '}
                  <code>?view=slug</code> 直达）
                </span>
                <span className="text-[11px] text-slate-500">已选 {enabledList.length} 套</span>
              </div>

              {slugValidation.hasError && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    存在为空、非法字符或重复的 ?view=slug 参数，请修改或一键自动去重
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

              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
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
                      className={`grid grid-cols-12 items-center gap-2 rounded-md border bg-white px-2.5 py-1.5 ${
                        isBadSlug ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'
                      }`}
                    >
                      <label className="col-span-4 flex items-center gap-1.5 font-medium text-slate-800">
                        <input
                          type="checkbox"
                          checked={row.enabled}
                          onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                          className="h-3.5 w-3.5 accent-blue-600"
                        />
                        <span className="truncate" title={doc.name}>
                          {doc.name}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={row.tabLabel}
                        disabled={!row.enabled}
                        onChange={(e) => updateRow(idx, { tabLabel: e.target.value })}
                        placeholder="访客可见视角名"
                        className="col-span-4 rounded border border-slate-200 px-2 py-1 text-[11px] disabled:opacity-40"
                      />
                      <div className="col-span-4 flex items-center gap-1">
                        <span className="text-[10px] text-slate-400">?view=</span>
                        <input
                          type="text"
                          value={row.slug}
                          disabled={!row.enabled}
                          onChange={(e) =>
                            updateRow(idx, {
                              slug: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                            })
                          }
                          className={`min-w-0 flex-1 rounded border px-1.5 py-1 font-mono text-[10.5px] disabled:opacity-40 ${
                            isBadSlug
                              ? 'border-rose-500 text-rose-700 focus:outline-none'
                              : 'border-slate-200'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {enabledList.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-600">默认首屏视角：</span>
                  <select
                    value={defaultSlug}
                    onChange={(e) => setDefaultSlug(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1"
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
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  网页标题 (&lt;title&gt;)
                </label>
                <input
                  type="text"
                  value={pageTitle}
                  onChange={(e) => setPageTitle(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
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
                <label className="mb-1 block font-semibold text-slate-700">返回按钮文字</label>
                <input
                  type="text"
                  value={homeLabel}
                  onChange={(e) => setHomeLabel(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            </div>

            {/* 3. Privacy & Interactive Toggles */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                <input
                  type="checkbox"
                  checked={maskPhone}
                  onChange={(e) => setMaskPhone(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                />
                <div>
                  <div className="inline-flex items-center gap-1 font-bold text-emerald-900">
                    <ShieldCheck className="h-3.5 w-3.5" /> 手机号在线轻脱敏
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-emerald-800/80">
                    公开网页自动隐藏手机号中间 4 位防爬虫，保留邮箱一键复制
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
                <input
                  type="checkbox"
                  checked={enableSkillHighlight}
                  onChange={(e) => setEnableSkillHighlight(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-800">通用技能标签点击高亮经历</div>
                  <p className="mt-0.5 text-[10.5px] text-slate-500">
                    自动抽取任意行业技能词，点击即可在页面高亮对应佐证经历
                  </p>
                </div>
              </label>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-slate-800">支持浅色 / 暗夜模式切换</span>
                <input
                  type="checkbox"
                  checked={enableDarkMode}
                  onChange={(e) => setEnableDarkMode(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-semibold text-slate-800">内嵌「下载当前视角矢量 PDF」</span>
                <input
                  type="checkbox"
                  checked={enablePdfDownload}
                  onChange={(e) => setEnablePdfDownload(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-600"
                />
              </label>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <span className="text-[11px] text-slate-500">
            单文件离线 HTML · 断网可运行 · 手机微信打开自适应
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              onClick={handlePreviewNewTab}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              新标签页打开
            </button>
            <button
              type="button"
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              onClick={handleDownloadHtml}
            >
              <Download className="h-3.5 w-3.5" />
              下载离线 HTML
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
