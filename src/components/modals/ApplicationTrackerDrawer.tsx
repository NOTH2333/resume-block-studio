import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Clock,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Pencil,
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
import { getDesktopApi } from '../../utils/desktopBridge';

interface ApplicationTrackerDrawerProps {
  initialPdfPath?: string;
  onClose: () => void;
}

const STATUS_META: Record<ApplicationStatus, { label: string; badgeClass: string }> = {
  applied: { label: '已投递', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  screening: { label: '筛选 / 笔试', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  interview: { label: '面试中', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  offer: { label: '已获 Offer', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: '未通过', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

function todayLocalYmd(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const ApplicationTrackerDrawer: React.FC<ApplicationTrackerDrawerProps> = ({
  initialPdfPath,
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

  const desktop = getDesktopApi();

  const [creating, setCreating] = useState(Boolean(initialPdfPath));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | ApplicationStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingRecord, setViewingRecord] = useState<ApplicationRecord | null>(null);

  // Create form state
  const [company, setCompany] = useState('');
  const [role, setRole] = useState(jdTitle || '');
  const [appliedAt, setAppliedAt] = useState(todayLocalYmd);
  const [status, setStatus] = useState<ApplicationStatus>('applied');
  const [resumeId, setResumeId] = useState(activeResumeId);
  const [formJdText, setFormJdText] = useState(jdText || '');
  const [notes, setNotes] = useState('');
  const [nextInterviewAt, setNextInterviewAt] = useState('');
  const [archivePdfCopy, setArchivePdfCopy] = useState(Boolean(initialPdfPath));

  // Edit record form state
  const [editDraft, setEditDraft] = useState<{
    company: string;
    role: string;
    appliedAt: string;
    nextInterviewAt: string;
    notes: string;
    jdText: string;
  } | null>(null);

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

  const duplicateMatch = useMemo(() => {
    const c = company.trim().toLowerCase();
    const r = role.trim().toLowerCase();
    if (!c) return null;
    return (
      applications.find(
        (a) =>
          a.company.trim().toLowerCase() === c &&
          (!r || a.role.trim().toLowerCase() === r)
      ) || null
    );
  }, [applications, company, role]);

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

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim()) {
      notify('请填写目标公司名称', { tone: 'warn' });
      return;
    }

    let archivedPdfPath: string | undefined;
    if (desktop && initialPdfPath && archivePdfCopy) {
      const archiveName = `${appliedAt}-${company.trim()}-${role.trim() || '简历'}.pdf`;
      const res = await desktop.saveArchivedPdf({
        sourcePdfPath: initialPdfPath,
        archiveName,
      });
      if (res.ok && res.archivedPath) archivedPdfPath = res.archivedPath;
    }

    addApplicationRecord({
      company: company.trim(),
      role: role.trim() || '目标岗位',
      appliedAt,
      status,
      resumeId,
      jdText: formJdText,
      notes,
      nextInterviewAt: nextInterviewAt.trim() || undefined,
      archivedPdfPath,
    });
    setCompany('');
    setNotes('');
    setNextInterviewAt('');
    setCreating(false);
  };

  const handleExportCsv = async () => {
    if (applications.length === 0) {
      notify('当前暂无可导出的投递记录', { tone: 'warn' });
      return;
    }
    const esc = (s?: string) => `"${(s || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    const header = ['公司', '岗位', '投递日期', '当前状态', '使用方案', '下轮面试提醒', '备注', '归档 PDF'];
    const rows = applications.map((a) => [
      esc(a.company),
      esc(a.role),
      esc(a.appliedAt),
      esc(STATUS_META[a.status].label),
      esc(a.snapshot.name),
      esc(a.nextInterviewAt),
      esc(a.notes),
      esc(a.archivedPdfPath),
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const fileName = `投递档案汇总-${todayLocalYmd()}.csv`;
    if (desktop) {
      const res = await desktop.saveFileDialog({
        defaultFileName: fileName,
        filters: [{ name: 'CSV 表格（Excel 可直接打开）', extensions: ['csv'] }],
        contentText: csv,
      });
      if (res.ok) notify('已导出投递档案表格 (.csv)');
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出投递档案表格 (.csv)');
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
        role="dialog"
        aria-modal="true"
        aria-label="投递档案与冻结快照"
        onClick={onClose}
      >
        <div
          className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-slate-700" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  投递档案与冻结快照 ({applications.length})
                </h3>
                <p className="text-[11.5px] text-slate-500">
                  自动冻结投递时的简历原件，支持编辑进度、面试提醒与导出表格
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50"
                onClick={() => void handleExportCsv()}
              >
                <Download className="h-3.5 w-3.5" />
                导出 CSV
              </button>
              <button
                type="button"
                aria-label="关闭抽屉"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={onClose}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="space-y-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3 text-[12px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 font-medium text-white hover:bg-slate-800"
                onClick={() => setCreating((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                {creating ? '收起登记表' : '归档本次投递'}
              </button>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索公司 / 岗位 / 备注…"
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-[12px] focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {(['ALL', 'applied', 'screening', 'interview', 'offer', 'rejected'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
                      filterStatus === st
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                    onClick={() => setFilterStatus(st)}
                  >
                    {st === 'ALL' ? `全部 (${applications.length})` : STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Create Form */}
          {creating && (
            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="space-y-2.5 border-b border-blue-200 bg-blue-50/40 px-5 py-3.5 text-[12px]"
            >
              <div className="font-semibold text-slate-900">归档新投递（自动冻结当前方案原件）</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="公司名称（必填）"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="投递岗位"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>

              {duplicateMatch && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11.5px] text-amber-800">
                  提示：已存在「{duplicateMatch.company} · {duplicateMatch.role}」（{duplicateMatch.appliedAt}）的投递记录，可确认是否重复投递或更新原记录。
                </div>
              )}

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
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={nextInterviewAt}
                  onChange={(e) => setNextInterviewAt(e.target.value)}
                  placeholder="下轮面试时间（可选，如 周五 14:00）"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="投递渠道 / 内推人 / 备注"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>

              <textarea
                rows={2}
                value={formJdText}
                onChange={(e) => setFormJdText(e.target.value)}
                placeholder="岗位 JD 摘要（已自动带入当前 JD，便于面试复盘）"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
              />

              {desktop && initialPdfPath && (
                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={archivePdfCopy}
                    onChange={(e) => setArchivePdfCopy(e.target.checked)}
                  />
                  同时将刚导出的 PDF 副本归档到本机数据目录 exports/ 文件夹
                </label>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
                  onClick={() => setCreating(false)}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800"
                >
                  确认冻结并归档
                </button>
              </div>
            </form>
          )}

          {/* Application List */}
          <div className="studio-scroll flex-1 space-y-2.5 overflow-y-auto p-5 text-[12px]">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-12 text-center text-slate-500">
                <Briefcase className="mx-auto mb-2 h-8 w-8 opacity-40" />
                <p>暂无投递档案</p>
                <p className="mt-1 text-[11.5px]">
                  导出 PDF 后可一键归档，永久留存投递时的简历原件与进度记录
                </p>
              </div>
            ) : (
              filtered.map((rec) => {
                const stMeta = STATUS_META[rec.status];
                const isEditing = editingId === rec.id && editDraft;
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition hover:border-slate-300"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editDraft.company}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, company: e.target.value })
                            }
                            placeholder="公司"
                            className="rounded border border-slate-300 px-2 py-1"
                          />
                          <input
                            type="text"
                            value={editDraft.role}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, role: e.target.value })
                            }
                            placeholder="岗位"
                            className="rounded border border-slate-300 px-2 py-1"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={editDraft.appliedAt}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, appliedAt: e.target.value })
                            }
                            className="rounded border border-slate-300 px-2 py-1"
                          />
                          <input
                            type="text"
                            value={editDraft.nextInterviewAt}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, nextInterviewAt: e.target.value })
                            }
                            placeholder="下轮面试时间"
                            className="rounded border border-slate-300 px-2 py-1"
                          />
                        </div>
                        <input
                          type="text"
                          value={editDraft.notes}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, notes: e.target.value })
                          }
                          placeholder="备注"
                          className="w-full rounded border border-slate-300 px-2 py-1"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.jdText}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, jdText: e.target.value })
                          }
                          placeholder="JD 摘要"
                          className="w-full rounded border border-slate-300 px-2 py-1"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="rounded border border-slate-200 px-2.5 py-1 text-slate-600"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft(null);
                            }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="rounded bg-slate-900 px-3 py-1 font-medium text-white"
                            onClick={() => {
                              updateApplicationRecord(rec.id, {
                                company: editDraft.company.trim() || rec.company,
                                role: editDraft.role.trim() || rec.role,
                                appliedAt: editDraft.appliedAt,
                                nextInterviewAt: editDraft.nextInterviewAt.trim() || undefined,
                                notes: editDraft.notes.trim() || undefined,
                                jdText: editDraft.jdText.trim() || undefined,
                              });
                              setEditingId(null);
                              setEditDraft(null);
                            }}
                          >
                            保存修改
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-bold text-slate-900">
                                {rec.company}
                              </span>
                              <span className="truncate text-[12px] font-medium text-slate-600">
                                · {rec.role}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" /> {rec.appliedAt}
                              </span>
                              <span>方案：{rec.snapshot.name}</span>
                              {rec.nextInterviewAt && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
                                  <Clock className="h-3 w-3" /> {rec.nextInterviewAt}
                                </span>
                              )}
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
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium focus:outline-none ${stMeta.badgeClass}`}
                          >
                            {Object.entries(STATUS_META).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {rec.notes && (
                          <p className="mt-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-[11.5px] text-slate-600">
                            备注：{rec.notes}
                          </p>
                        )}

                        {rec.statusHistory && rec.statusHistory.length > 1 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-400">
                            {rec.statusHistory.slice(-4).map((h, i) => (
                              <span key={i}>
                                {i > 0 ? '→ ' : ''}
                                {STATUS_META[h.status]?.label || h.status} ({h.at.slice(5, 10)})
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11.5px] font-medium text-white hover:bg-slate-800"
                              onClick={() => setViewingRecord(rec)}
                            >
                              <Eye className="h-3.5 w-3.5" /> 回看原件
                            </button>
                            <button
                              type="button"
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11.5px] text-slate-700 hover:bg-slate-50"
                              onClick={() => handleReprintSnapshot(rec)}
                            >
                              <Printer className="h-3.5 w-3.5" /> 重打
                            </button>
                            <button
                              type="button"
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11.5px] text-slate-700 hover:bg-slate-50"
                              onClick={() => {
                                cloneApplicationSnapshotToResume(rec.id);
                                onClose();
                              }}
                            >
                              <Copy className="h-3.5 w-3.5" /> 克隆改版
                            </button>
                            {desktop && rec.archivedPdfPath && (
                              <button
                                type="button"
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11.5px] text-slate-700 hover:bg-slate-50"
                                onClick={() => void desktop.openPathInExplorer(rec.archivedPdfPath!)}
                              >
                                <FolderOpen className="h-3.5 w-3.5" /> PDF 位置
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="编辑此条投递记录"
                              onClick={() => {
                                setEditingId(rec.id);
                                setEditDraft({
                                  company: rec.company,
                                  role: rec.role,
                                  appliedAt: rec.appliedAt,
                                  nextInterviewAt: rec.nextInterviewAt || '',
                                  notes: rec.notes || '',
                                  jdText: rec.jdText || '',
                                });
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="删除投递记录"
                              onClick={async () => {
                                const ok = await useDialogStore.getState().confirm({
                                  title: '删除投递档案',
                                  message: `确定删除「${rec.company} · ${rec.role}」的投递记录与快照？（删除后可点击底部撤销按钮恢复）`,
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
                      </>
                    )}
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
                <p className="text-[11.5px] text-slate-500">
                  只读不可变副本 · 即使后续修改了原简历方案，此快照仍保持投递当日原貌
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  onClick={() => handleReprintSnapshot(viewingRecord)}
                >
                  <Printer className="h-3.5 w-3.5" /> 重打此原件 PDF
                </button>
                <button
                  type="button"
                  aria-label="关闭快照预览"
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
