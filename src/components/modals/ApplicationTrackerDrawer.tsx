import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Copy,
  Eye,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ApplicationRecord, ApplicationStatus } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { generateInteractiveWebResumeHtml } from '../../utils/webResumeExporter';

interface ApplicationTrackerDrawerProps {
  onClose: () => void;
}

const STATUS_META: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  applied: { label: '已投递', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' },
  screening: { label: '筛选 / 笔试', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  interview: { label: '面试推进中', badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  offer: { label: '已拿 Offer', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  rejected: { label: '暂未通过', badgeClass: 'bg-slate-100 text-slate-500 border-slate-200' },
};

export const ApplicationTrackerDrawer: React.FC<ApplicationTrackerDrawerProps> = ({
  onClose,
}) => {
  const applications = useWorkbenchStore((s) => s.applications);
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const jdTitle = useWorkbenchStore((s) => s.jdTitle);
  const jdText = useWorkbenchStore((s) => s.jdText);
  const addApplicationRecord = useWorkbenchStore((s) => s.addApplicationRecord);
  const updateApplicationRecord = useWorkbenchStore((s) => s.updateApplicationRecord);
  const deleteApplicationRecord = useWorkbenchStore((s) => s.deleteApplicationRecord);
  const cloneApplicationSnapshotToResume = useWorkbenchStore(
    (s) => s.cloneApplicationSnapshotToResume
  );
  const notify = useWorkbenchStore((s) => s.notify);

  const [creating, setCreating] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'ALL' | ApplicationStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingRecord, setViewingRecord] = useState<ApplicationRecord | null>(null);

  // New application form state
  const [company, setCompany] = useState('');
  const [role, setRole] = useState(jdTitle || '');
  const [appliedAt, setAppliedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<ApplicationStatus>('applied');
  const [resumeId, setResumeId] = useState(activeResumeId);
  const [formJdText, setFormJdText] = useState(jdText || '');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (viewingRecord) setViewingRecord(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [viewingRecord, onClose]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((a) => {
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (q) {
        const hay = `${a.company} ${a.role} ${a.notes || ''} ${a.snapshot.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, filterStatus, searchQuery]);

  const snapshotPreviewHtml = useMemo(() => {
    if (!viewingRecord) return '';
    return generateInteractiveWebResumeHtml([viewingRecord.snapshot], {
      pageTitle: `${viewingRecord.company}-${viewingRecord.role}-投递快照`,
      homeUrl: '',
      homeLabel: '',
      defaultSlug: 'snapshot',
      maskPhone: false,
      enableDarkMode: false,
      enableSkillHighlight: false,
      enablePdfDownload: true,
      perspectives: [
        {
          resumeId: viewingRecord.snapshot.id,
          enabled: true,
          tabLabel: `${viewingRecord.company} · ${viewingRecord.role}`,
          slug: 'snapshot',
        },
      ],
    });
  }, [viewingRecord]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim()) {
      notify('请填写目标公司名称');
      return;
    }
    addApplicationRecord({
      company: company.trim(),
      role: role.trim() || '校招岗位',
      appliedAt,
      status,
      resumeId,
      jdText: formJdText,
      notes,
    });
    setCompany('');
    setNotes('');
    setCreating(false);
  };

  const handleReprintSnapshot = (rec: ApplicationRecord) => {
    const html = generateInteractiveWebResumeHtml([rec.snapshot], {
      pageTitle: `${rec.snapshot.header.name || '简历'}-${rec.company}-${rec.role}`,
      homeUrl: '',
      homeLabel: '',
      defaultSlug: 'snapshot',
      maskPhone: false,
      enableDarkMode: false,
      enableSkillHighlight: false,
      enablePdfDownload: true,
      perspectives: [
        {
          resumeId: rec.snapshot.id,
          enabled: true,
          tabLabel: rec.snapshot.name,
          slug: 'snapshot',
        },
      ],
    });
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => document.body.removeChild(iframe), 1200);
      }
    };
    iframe.srcdoc = html;
  };

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
      >
        <div
          className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  📌 投递档案 & 不可变简历快照 ({applications.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  每次投递自动冻结当时简历原件，面试前 1 秒回看、重打 PDF 或克隆改版
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="关闭抽屉"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Action + Filter Bar */}
          <div className="space-y-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-indigo-600"
                onClick={() => setCreating((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                {creating ? '收起登记表' : '归档本次投递快照'}
              </button>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索公司 / 岗位 / 备注..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {(['ALL', 'applied', 'screening', 'interview', 'offer', 'rejected'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                      filterStatus === st
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                    onClick={() => setFilterStatus(st)}
                  >
                    {st === 'ALL' ? `全部 (${applications.length})` : STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          {/* New Snapshot Creation Form */}
          {creating && (
            <form
              onSubmit={handleCreateSubmit}
              className="space-y-2.5 border-b border-indigo-200 bg-indigo-50/50 px-5 py-3.5 text-xs"
            >
              <div className="font-bold text-indigo-950">
                冻结当前简历为不可变投递快照（随本机文件与 GitHub 私有云同步）
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="公司名称（必填，如：某半导体原厂）"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="投递岗位（如：大客户销售工程师）"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  value={appliedAt}
                  onChange={(e) => setAppliedAt(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
                />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
                >
                  {Object.entries(STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={resumeId}
                  onChange={(e) => setResumeId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      方案：{r.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={formJdText}
                onChange={(e) => setFormJdText(e.target.value)}
                placeholder="粘贴该岗位 JD 摘要（可选，便于面试前对照复盘）"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="投递渠道 / 内推人 / 面试备注（可选）"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1 text-slate-600 hover:bg-slate-50"
                  onClick={() => setCreating(false)}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-indigo-600 px-3.5 py-1 font-semibold text-white hover:bg-indigo-700"
                >
                  确认冻结并归档
                </button>
              </div>
            </form>
          )}

          {/* Application List */}
          <div className="studio-scroll flex-1 space-y-2.5 overflow-y-auto p-5 text-xs">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-12 text-center text-slate-400">
                <Briefcase className="mx-auto mb-2 h-8 w-8 opacity-40" />
                <p>暂无投递档案</p>
                <p className="mt-1 text-[11px]">
                  每次导出 PDF 投递后，点击上方「归档本次投递快照」即可永久留存当年原件
                </p>
              </div>
            ) : (
              filtered.map((rec) => {
                const stMeta = STATUS_META[rec.status];
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:border-indigo-300"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-slate-900">
                            {rec.company}
                          </span>
                          <span className="truncate text-xs font-medium text-slate-600">
                            · {rec.role}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
                          <span className="inline-flex items-center gap-0.5">
                            <Calendar className="h-3 w-3" /> {rec.appliedAt}
                          </span>
                          <span>冻结方案：{rec.snapshot.name}</span>
                        </div>
                      </div>

                      <select
                        value={rec.status}
                        onChange={(e) =>
                          updateApplicationRecord(rec.id, {
                            status: e.target.value as ApplicationStatus,
                          })
                        }
                        aria-label="更新投递进度"
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold focus:outline-none ${stMeta.badgeClass}`}
                      >
                        {Object.entries(STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {rec.notes && (
                      <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        备注：{rec.notes}
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
                          onClick={() => setViewingRecord(rec)}
                        >
                          <Eye className="h-3 w-3" /> 回看投递原件
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          onClick={() => handleReprintSnapshot(rec)}
                        >
                          <Printer className="h-3 w-3" /> 重打 PDF
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                          onClick={() => {
                            cloneApplicationSnapshotToResume(rec.id);
                            onClose();
                          }}
                        >
                          <Copy className="h-3 w-3" /> 克隆去改版
                        </button>
                      </div>

                      <button
                        type="button"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除此投递记录"
                        aria-label="删除投递记录"
                        onClick={async () => {
                          const ok = await useDialogStore.getState().confirm({
                            title: '删除投递档案',
                            message: `确定删除「${rec.company} · ${rec.role}」的投递记录与快照？（可 Ctrl+Z 撤销）`,
                            confirmLabel: '确认删除',
                            danger: true,
                          });
                          if (ok) deleteApplicationRecord(rec.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Immutable Snapshot Viewer Modal */}
      {viewingRecord && (
        <div
          className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]"
          onClick={() => setViewingRecord(null)}
        >
          <div
            className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  冻结原件快照：{viewingRecord.company} · {viewingRecord.role}（
                  {viewingRecord.appliedAt}）
                </h4>
                <p className="text-[11px] text-slate-500">
                  只读不可变副本 · 即使后续修改了原简历方案，此快照永远忠实还原当时投递内容
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  onClick={() => handleReprintSnapshot(viewingRecord)}
                >
                  <Printer className="h-3.5 w-3.5" /> 重打此原件 PDF
                </button>
                <button
                  type="button"
                  aria-label="关闭快照预览"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  onClick={() => setViewingRecord(null)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden bg-slate-200 p-3">
              <iframe
                title="投递快照原件预览"
                srcDoc={snapshotPreviewHtml}
                className="h-full w-full rounded-lg border border-slate-300 bg-white shadow-md"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
