import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileDown,
  FileJson,
  FileUp,
  Flame,
  FolderOpen,
  HardDrive,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unplug,
  X,
} from 'lucide-react';
import type { GitHubCommitEntry } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import {
  isFileSystemAccessSupported,
  pickExistingLocalFile,
  pickNewLocalFile,
  summarizeWorkbenchJson,
  type NativeFileSystemFileHandle,
} from '../../utils/localFileSync';
import {
  computeContentHash,
  fetchVaultAtCommit,
  listVaultCommits,
  pullFromGitHubVault,
  pushToGitHubVault,
  verifyPrivateRepo,
} from '../../utils/githubSync';

interface GitHubSyncModalProps {
  onClose: () => void;
  initialTab?: 'local' | 'cloud' | 'history';
}

function formatTime(ts?: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const GitHubSyncModal: React.FC<GitHubSyncModalProps> = ({
  onClose,
  initialTab = 'local',
}) => {
  const localFileStatus = useWorkbenchStore((s) => s.localFileStatus);
  const localFileName = useWorkbenchStore((s) => s.localFileName);
  const localFileLastSavedAt = useWorkbenchStore((s) => s.localFileLastSavedAt);
  const localFileError = useWorkbenchStore((s) => s.localFileError);
  const bindLocalFileHandle = useWorkbenchStore((s) => s.bindLocalFileHandle);
  const reauthorizeLocalFile = useWorkbenchStore((s) => s.reauthorizeLocalFile);
  const flushToLocalFileNow = useWorkbenchStore((s) => s.flushToLocalFileNow);
  const unbindLocalFile = useWorkbenchStore((s) => s.unbindLocalFile);

  const ghConfig = useWorkbenchStore((s) => s.ghConfig);
  const ghDirty = useWorkbenchStore((s) => s.ghDirty);
  const setGhConfig = useWorkbenchStore((s) => s.setGhConfig);
  const markGhSynced = useWorkbenchStore((s) => s.markGhSynced);
  const clearSessionAndBurnData = useWorkbenchStore((s) => s.clearSessionAndBurnData);

  const exportBackupJson = useWorkbenchStore((s) => s.exportBackupJson);
  const importBackupJson = useWorkbenchStore((s) => s.importBackupJson);
  const notify = useWorkbenchStore((s) => s.notify);

  const [tab, setTab] = useState<'local' | 'cloud' | 'history'>(initialTab);
  const fileFallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Non-empty file protection state for Local Disk File first bind
  const [pendingBind, setPendingBind] = useState<{
    handle: NativeFileSystemFileHandle;
    existingText: string;
    summary: ReturnType<typeof summarizeWorkbenchJson>;
  } | null>(null);

  // GitHub Sync UI states
  const [owner, setOwner] = useState(ghConfig.owner);
  const [repo, setRepo] = useState(ghConfig.repo);
  const [branch, setBranch] = useState(ghConfig.branch);
  const [filePath, setFilePath] = useState(ghConfig.filePath);
  const [token, setToken] = useState(ghConfig.token);
  const [ephemeralMode, setEphemeralMode] = useState(ghConfig.ephemeralMode);
  const [commitNote, setCommitNote] = useState('');
  const [showPatGuide, setShowPatGuide] = useState(false);

  const [verifyMsg, setVerifyMsg] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflictState, setConflictState] = useState<{ message: string } | null>(null);

  // History Time Machine state
  const [commits, setCommits] = useState<GitHubCommitEntry[]>([]);
  const [commitsLoading, setCommitsLoading] = useState(false);
  const [commitsError, setCommitsError] = useState<string | null>(null);
  const [previewCommit, setPreviewCommit] = useState<{
    sha: string;
    message: string;
    jsonText: string;
    summary: ReturnType<typeof summarizeWorkbenchJson>;
  } | null>(null);

  const fsSupported = isFileSystemAccessSupported();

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

  const currentFormConfig = () => ({
    ...ghConfig,
    owner: owner.trim(),
    repo: repo.trim(),
    branch: branch.trim() || 'main',
    filePath: filePath.trim() || 'workbench-data.json',
    token: token.trim(),
    ephemeralMode,
  });

  const persistFormConfig = () => {
    const next = currentFormConfig();
    setGhConfig(next);
    return next;
  };

  // ==================== TAB 1: LOCAL DISK FILE ====================
  const handleBindNewFile = async () => {
    try {
      const picked = await pickNewLocalFile('my-resume-data.json');
      if (!picked) return;
      if (picked.isNonEmpty) {
        setPendingBind({
          handle: picked.handle,
          existingText: picked.existingText,
          summary: summarizeWorkbenchJson(picked.existingText),
        });
        return;
      }
      await bindLocalFileHandle(picked.handle, 'write_canvas');
    } catch (err) {
      notify(`选择文件失败：${err instanceof Error ? err.message : '未知错误'}`);
    }
  };

  const handleBindExistingFile = async () => {
    try {
      const picked = await pickExistingLocalFile();
      if (!picked) return;
      if (picked.isNonEmpty) {
        setPendingBind({
          handle: picked.handle,
          existingText: picked.existingText,
          summary: summarizeWorkbenchJson(picked.existingText),
        });
        return;
      }
      await bindLocalFileHandle(picked.handle, 'write_canvas');
    } catch (err) {
      notify(`打开文件失败：${err instanceof Error ? err.message : '未知错误'}`);
    }
  };

  const downloadManualJson = (filenamePrefix = 'my-resume-data') => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出全量 JSON 数据文件');
  };

  const handleFallbackImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      importBackupJson(String(reader.result || ''));
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  // ==================== TAB 2: GITHUB PRIVATE VAULT ====================
  const handleVerifyRepo = async () => {
    setBusy(true);
    setVerifyMsg(null);
    setConflictState(null);
    try {
      const cfg = persistFormConfig();
      const res = await verifyPrivateRepo(cfg);
      if (res.ok) {
        setVerifyMsg({
          type: 'ok',
          text: `✓ 校验通过：「${res.fullName}」确认为 Private 私有仓（默认分支 ${res.defaultBranch}），可安全按需同步。`,
        });
      } else {
        setVerifyMsg({ type: 'error', text: res.reason });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async (force = false) => {
    setBusy(true);
    setVerifyMsg(null);
    setConflictState(null);
    try {
      const cfg = persistFormConfig();
      const jsonText = exportBackupJson();
      const res = await pushToGitHubVault(cfg, jsonText, commitNote, { force });
      if (res.status === 'ok') {
        markGhSynced(res.sha, res.hash, res.committedAt);
        setCommitNote('');
        setVerifyMsg({
          type: 'ok',
          text: `☁️ 上传成功！已安全推送至私有仓 ${cfg.owner}/${cfg.repo}（SHA: ${res.sha.slice(0, 7)}）。`,
        });
        notify('已按需上传最新简历数据至 GitHub 私有保险库');
      } else if (res.status === 'conflict') {
        setConflictState({ message: res.message });
      } else {
        setVerifyMsg({ type: 'error', text: res.message });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async (backupLocalFirst = false) => {
    setBusy(true);
    setVerifyMsg(null);
    setConflictState(null);
    try {
      if (backupLocalFirst) {
        downloadManualJson('local-backup-before-pull');
      }
      const cfg = persistFormConfig();
      const res = await pullFromGitHubVault(cfg);
      if (res.status === 'ok') {
        const imported = importBackupJson(res.jsonText);
        if (imported) {
          markGhSynced(res.sha, res.hash, Date.now());
          if (localFileStatus === 'synced') {
            await flushToLocalFileNow();
          }
          setVerifyMsg({
            type: 'ok',
            text: `⬇️ 拉取成功！已同步云端最新数据（SHA: ${res.sha.slice(0, 7)}，支持 Ctrl+Z 撤销）${
              localFileStatus === 'synced' ? '，并已同步回写本机硬盘文件。' : '。'
            }`,
          });
        }
      } else {
        setVerifyMsg({ type: 'error', text: res.message });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBurnExit = async () => {
    const ok = await useDialogStore.getState().confirm({
      title: '公用电脑一键清场退出',
      message:
        '确定立即清除本浏览器内的全部简历缓存、本地文件句柄与 GitHub Token？（不会影响你的硬盘原文件或 GitHub 私有云数据）',
      confirmLabel: '🔥 立即彻底清场',
      danger: true,
    });
    if (!ok) return;
    await clearSessionAndBurnData();
    onClose();
  };

  // ==================== TAB 3: COMMIT TIME MACHINE ====================
  const loadCommitHistory = async () => {
    setCommitsLoading(true);
    setCommitsError(null);
    setPreviewCommit(null);
    try {
      const cfg = persistFormConfig();
      const res = await listVaultCommits(cfg, 20);
      if (res.ok) {
        setCommits(res.commits);
      } else {
        setCommitsError(res.message);
      }
    } finally {
      setCommitsLoading(false);
    }
  };

  const handlePreviewCommit = async (entry: GitHubCommitEntry) => {
    setBusy(true);
    try {
      const cfg = currentFormConfig();
      const res = await fetchVaultAtCommit(cfg, entry.sha);
      if (res.ok) {
        setPreviewCommit({
          sha: entry.sha,
          message: entry.message,
          jsonText: res.jsonText,
          summary: res.summary,
        });
      } else {
        notify(`预览历史失败：${res.message}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreCommit = async () => {
    if (!previewCommit) return;
    const ok = await useDialogStore.getState().confirm({
      title: '恢复到云端历史版本',
      message: `确定将当前工作台恢复到提交「${previewCommit.message}」（${previewCommit.summary.resumeCount} 套简历、${previewCommit.summary.libraryCount} 块积木）？恢复前会自动压入撤销栈，随时可 Ctrl+Z 反悔。`,
      confirmLabel: '一键安全恢复',
    });
    if (!ok) return;
    const imported = importBackupJson(previewCommit.jsonText);
    if (imported) {
      const hash = computeContentHash(previewCommit.jsonText);
      setGhConfig({ lastSyncedHash: hash });
      if (localFileStatus === 'synced') {
        await flushToLocalFileNow();
      }
      notify('已恢复至所选云端历史版本（可 Ctrl+Z 撤销）');
      onClose();
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                本机硬盘存储 & GitHub 私有云按需同步中心
              </h3>
              <p className="text-[11px] text-slate-500">
                平时 100% 离线直写本机真实文件 · 必要时手动上传 Private 私有保险库 · 换电脑随时打开接着排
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

        {/* 3 Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 text-xs font-semibold">
          <button
            type="button"
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
              tab === 'local'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setTab('local')}
          >
            <HardDrive className="h-3.5 w-3.5 text-emerald-600" />
            本机磁盘文件
          </button>
          <button
            type="button"
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
              tab === 'cloud'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setTab('cloud')}
          >
            <Cloud className="h-3.5 w-3.5 text-blue-600" />
            按需云同步
            {ghDirty && <span className="h-2 w-2 rounded-full bg-amber-500" title="有未上传改动" />}
          </button>
          <button
            type="button"
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => {
              setTab('history');
              if (commits.length === 0 && token.trim()) void loadCommitHistory();
            }}
          >
            <History className="h-3.5 w-3.5 text-indigo-600" />
            云端历史时光机
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* ============ TAB 1: LOCAL DISK FILE ============ */}
          {tab === 'local' && (
            <>
              <div
                className={`rounded-xl border p-3.5 ${
                  localFileStatus === 'synced' || localFileStatus === 'saving'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : localFileStatus === 'needs-permission'
                      ? 'border-amber-300 bg-amber-50/80'
                      : localFileStatus === 'error'
                        ? 'border-rose-300 bg-rose-50/70'
                        : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    {localFileStatus === 'synced' || localFileStatus === 'saving' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : localFileStatus === 'needs-permission' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                    ) : (
                      <FileJson className="h-4 w-4 text-slate-500" />
                    )}
                    <span>
                      {localFileStatus === 'synced'
                        ? `已直连本机硬盘文件：${localFileName}`
                        : localFileStatus === 'saving'
                          ? `正在落盘写入：${localFileName}...`
                          : localFileStatus === 'needs-permission'
                            ? `上次已绑定「${localFileName}」，点击一键恢复自动直写`
                            : localFileStatus === 'unsupported'
                              ? '当前浏览器不支持直连硬盘 API（已启用手动 JSON 备份模式）'
                              : '尚未绑定本机真实硬盘文件（当前仅存在浏览器热缓存）'}
                    </span>
                  </div>
                  {localFileLastSavedAt && (
                    <span className="text-[10.5px] font-medium text-emerald-800">
                      最近落盘：{formatTime(localFileLastSavedAt)}
                    </span>
                  )}
                </div>
                {localFileError && (
                  <p className="mt-1.5 text-[11px] text-rose-700">错误详情：{localFileError}</p>
                )}
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  推荐在常用电脑上绑定 <code className="rounded bg-white px-1">G:\简历规划\my-resume-data.json</code>：
                  每次修改 500ms 后自动原子直写硬盘，哪怕清空浏览器缓存或彻底断网，你的全部积木库、简历方案与投递快照都稳如磐石。
                </p>
              </div>

              {/* Non-empty file protection modal inside Tab 1 */}
              {pendingBind && (
                <div className="rounded-xl border-2 border-blue-400 bg-blue-50/80 p-3.5 shadow-sm">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                    <ShieldAlert className="h-4 w-4 text-blue-600" />
                    检测到所选文件「{pendingBind.handle.name}」已有内容，请选择同步方向（防止误覆盖）：
                  </div>
                  <div className="mt-1.5 rounded-md bg-white px-2.5 py-2 text-[11px] text-slate-700">
                    {pendingBind.summary.valid ? (
                      <>
                        文件包含 <strong>{pendingBind.summary.resumeCount} 套简历方案</strong>、
                        <strong>{pendingBind.summary.libraryCount} 块积木零件</strong>
                        {pendingBind.summary.appCount > 0 && (
                          <>
                            、<strong>{pendingBind.summary.appCount} 条投递快照</strong>
                          </>
                        )}
                        <div className="mt-0.5 truncate text-[10.5px] text-slate-500">
                          方案预览：{pendingBind.summary.resumeNames.join(' / ')}
                        </div>
                      </>
                    ) : (
                      <span className="text-amber-700">
                        该文件不是标准工作台备份格式，建议选择「用当前画布写入该文件」或取消重选。
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {pendingBind.summary.valid && (
                      <button
                        type="button"
                        className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
                        onClick={async () => {
                          await bindLocalFileHandle(
                            pendingBind.handle,
                            'load_file',
                            pendingBind.existingText
                          );
                          setPendingBind(null);
                        }}
                      >
                        📥 读取该文件覆盖当前画布
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
                      onClick={async () => {
                        await bindLocalFileHandle(pendingBind.handle, 'write_canvas');
                        setPendingBind(null);
                      }}
                    >
                      💾 用当前画布写入覆盖该文件
                    </button>
                    <button
                      type="button"
                      className="ml-auto text-slate-500 hover:text-slate-800"
                      onClick={() => setPendingBind(null)}
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}

              {fsSupported && (
                <div className="grid grid-cols-2 gap-2.5">
                  {localFileStatus === 'needs-permission' && (
                    <button
                      type="button"
                      className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 py-2 font-bold text-white hover:bg-amber-700"
                      onClick={() => void reauthorizeLocalFile()}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      一键重新授权并恢复直写「{localFileName}」
                    </button>
                  )}

                  <button
                    type="button"
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-blue-600"
                    onClick={handleBindNewFile}
                  >
                    <Save className="h-3.5 w-3.5" />
                    新建 / 指定本机 .json 文件
                  </button>
                  <button
                    type="button"
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 font-semibold text-slate-800 hover:border-blue-400 hover:text-blue-700"
                    onClick={handleBindExistingFile}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开已有本机 .json 并绑定
                  </button>

                  {localFileName && (
                    <>
                      <button
                        type="button"
                        disabled={localFileStatus !== 'synced'}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                        onClick={async () => {
                          const ok = await flushToLocalFileNow();
                          if (ok) notify(`已立即将最新数据写入「${localFileName}」`);
                        }}
                      >
                        <Save className="h-3.5 w-3.5" /> 立即手动落盘
                      </button>
                      <button
                        type="button"
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1.5 font-medium text-slate-600 hover:border-rose-300 hover:text-rose-600"
                        onClick={() => void unbindLocalFile()}
                      >
                        <Unplug className="h-3.5 w-3.5" /> 解绑当前文件
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Manual JSON Fallback (always available) */}
              <div className="border-t border-slate-200 pt-3">
                <div className="mb-2 font-semibold text-slate-700">
                  通用手动备份 / 跨设备文件迁移（兼容所有浏览器）
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                    onClick={() => downloadManualJson('my-resume-data')}
                  >
                    <FileDown className="h-3.5 w-3.5 text-blue-600" />
                    下载全量 .json 备份
                  </button>
                  <button
                    type="button"
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                    onClick={() => fileFallbackInputRef.current?.click()}
                  >
                    <FileUp className="h-3.5 w-3.5 text-emerald-600" />
                    从 .json 文件恢复
                  </button>
                </div>
                <input
                  ref={fileFallbackInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleFallbackImportFile}
                />
              </div>
            </>
          )}

          {/* ============ TAB 2: ON-DEMAND GITHUB PRIVATE VAULT ============ */}
          {tab === 'cloud' && (
            <>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] leading-relaxed text-indigo-950">
                <div className="flex items-center gap-1.5 font-bold">
                  <Lock className="h-3.5 w-3.5 text-indigo-600" />
                  绝对隐私保障：强制校验 Private 私有库 + 绝不后台偷传
                </div>
                <p className="mt-1 text-indigo-900/80">
                  只有当你主动点击「按需上传」时才会推送至你的私有库（如{' '}
                  <code>NOTH2333/resume-studio-vault</code>）。Token 绝不会写入任何简历{' '}
                  <code>.json</code> 数据文件。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">GitHub 用户名</label>
                  <input
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="NOTH2333"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    私有保险库名（强制 Private）
                  </label>
                  <input
                    type="text"
                    value={repo}
                    onChange={(e) => setRepo(e.target.value)}
                    placeholder="resume-studio-vault"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">分支名</label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="main"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">云端数据文件路径</label>
                  <input
                    type="text"
                    value={filePath}
                    onChange={(e) => setFilePath(e.target.value)}
                    placeholder="workbench-data.json"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                    GitHub Fine-Grained PAT Token（仅授权单仓 Contents 读写）
                  </label>
                  <button
                    type="button"
                    className="text-[11px] font-medium text-blue-600 hover:underline"
                    onClick={() => setShowPatGuide((v) => !v)}
                  >
                    {showPatGuide ? '收起申请指引' : '1 分钟申请最小权限 Token →'}
                  </button>
                </div>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="github_pat_..."
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono"
                />

                {showPatGuide && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600">
                    <ol className="list-decimal space-y-1 pl-4">
                      <li>
                        打开{' '}
                        <a
                          href="https://github.com/settings/personal-access-tokens/new"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-semibold text-blue-600 hover:underline"
                        >
                          GitHub Fine-Grained PAT 创建页 <ExternalLink className="h-3 w-3" />
                        </a>
                      </li>
                      <li>
                        Repository access 选择 <strong>Only select repositories</strong> → 仅勾选{' '}
                        <code>{repo || 'resume-studio-vault'}</code>
                      </li>
                      <li>
                        Repository permissions 中将 <strong>Contents</strong> 设为{' '}
                        <strong>Read and write</strong>（其余全部保持 No access）
                      </li>
                      <li>点击 Generate token 复制粘贴至上方即可，安全极小权限！</li>
                    </ol>
                  </div>
                )}
              </div>

              {/* Device Security Mode */}
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${
                    !ephemeralMode
                      ? 'border-blue-500 bg-blue-50/60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="gh-security-mode"
                    checked={!ephemeralMode}
                    onChange={() => {
                      setEphemeralMode(false);
                      setGhConfig({ ephemeralMode: false, token: token.trim() });
                    }}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div>
                    <div className="font-bold text-slate-900">常用电脑模式</div>
                    <div className="text-[10.5px] text-slate-500">
                      Token 仅存本机浏览器 localStorage
                    </div>
                  </div>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${
                    ephemeralMode
                      ? 'border-amber-500 bg-amber-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="gh-security-mode"
                    checked={ephemeralMode}
                    onChange={() => {
                      setEphemeralMode(true);
                      setGhConfig({ ephemeralMode: true, token: token.trim() });
                    }}
                    className="mt-0.5 accent-amber-600"
                  />
                  <div>
                    <div className="font-bold text-amber-950">公用电脑 · 阅后即焚</div>
                    <div className="text-[10.5px] text-amber-800/80">
                      仅存 sessionStorage，关页自动销毁
                    </div>
                  </div>
                </label>
              </div>

              {/* Verify / Status Message */}
              {verifyMsg && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                    verifyMsg.type === 'ok'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-rose-300 bg-rose-50 font-medium text-rose-800'
                  }`}
                >
                  {verifyMsg.text}
                </div>
              )}

              {/* 409 Conflict 3-Option Resolution Panel */}
              {conflictState && (
                <div className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5">
                  <div className="flex items-start gap-2 font-bold text-amber-950">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>{conflictState.message}</span>
                  </div>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      className="flex w-full items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-left font-semibold text-white hover:bg-blue-600 disabled:opacity-40"
                      onClick={() => void handlePull(true)}
                    >
                      <span>🛡️ 1. 先把本地另存为备份文件，再拉取云端最新（推荐）</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                      onClick={() => void handlePull(false)}
                    >
                      <span>⬇️ 2. 直接用云端最新覆盖本地（同步回写本机磁盘文件）</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="flex w-full items-center justify-between rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-left font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-40"
                      onClick={() => void handlePush(true)}
                    >
                      <span>⬆️ 3. 强制以当前本地版本覆盖云端私有仓</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Manual Push / Pull Action Box */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-800">手动按需同步操作</span>
                  <span className="text-slate-500">
                    上次同步：{formatTime(ghConfig.lastSyncedAt)}
                    {ghConfig.lastSyncedSha ? ` (${ghConfig.lastSyncedSha.slice(0, 7)})` : ''}
                  </span>
                </div>

                <input
                  type="text"
                  value={commitNote}
                  onChange={(e) => setCommitNote(e.target.value)}
                  placeholder="可选本次上传备注，如：更新某半导体公司定制简历与投递记录..."
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white py-2 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    onClick={handleVerifyRepo}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    校验私库
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-600 bg-blue-50 py-2 font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                    onClick={() => void handlePull(false)}
                  >
                    <CloudDownload className="h-3.5 w-3.5" />
                    拉取最新 (Pull)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                    onClick={() => void handlePush(false)}
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    按需上传 (Push)
                  </button>
                </div>
              </div>

              {/* Public computer burn-after-reading button */}
              <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/50 px-3 py-2">
                <span className="text-[11px] text-rose-900">
                  在学校/公司/公用电脑用完后，可一键清除所有浏览器缓存与 Token：
                </span>
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                  onClick={() => void handleBurnExit()}
                >
                  <Flame className="h-3 w-3" /> 一键清场退出
                </button>
              </div>
            </>
          )}

          {/* ============ TAB 3: COMMIT HISTORY TIME MACHINE ============ */}
          {tab === 'history' && (
            <>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">
                  私有仓最近 20 条版本提交记录（任意时刻无损回滚）
                </span>
                <button
                  type="button"
                  disabled={commitsLoading}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  onClick={() => void loadCommitHistory()}
                >
                  <RefreshCw className={`h-3 w-3 ${commitsLoading ? 'animate-spin' : ''}`} />
                  刷新历史
                </button>
              </div>

              {commitsError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                  {commitsError}
                </div>
              )}

              {previewCommit && (
                <div className="rounded-xl border-2 border-indigo-400 bg-indigo-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-indigo-950">
                      版本预览：{previewCommit.message} ({previewCommit.sha.slice(0, 7)})
                    </div>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      onClick={() => void handleRestoreCommit()}
                    >
                      <RotateCcw className="h-3 w-3" /> 一键恢复到此版本
                    </button>
                  </div>
                  <div className="mt-1.5 text-[11px] text-indigo-900">
                    包含 <strong>{previewCommit.summary.resumeCount} 套简历方案</strong> ·{' '}
                    <strong>{previewCommit.summary.libraryCount} 块积木</strong> ·{' '}
                    <strong>{previewCommit.summary.appCount} 条投递快照</strong>
                    <div className="mt-0.5 text-[10.5px] text-indigo-700">
                      方案列表：{previewCommit.summary.resumeNames.join(' / ')}
                    </div>
                  </div>
                </div>
              )}

              <div className="max-h-72 space-y-1.5 overflow-y-auto">
                {commits.length === 0 && !commitsLoading ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-10 text-center text-slate-400">
                    点击右上角「刷新历史」拉取私有库 Commit 时光机记录（请先在「按需云同步」填写 Token）
                  </div>
                ) : (
                  commits.map((c) => (
                    <div
                      key={c.sha}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
                        previewCommit?.sha === c.sha
                          ? 'border-indigo-400 bg-indigo-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-800">{c.message}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-slate-400">
                          <code className="rounded bg-slate-100 px-1 text-slate-600">
                            {c.shortSha}
                          </code>
                          <span>{c.author}</span>
                          <span>{c.date ? new Date(c.date).toLocaleString('zh-CN') : ''}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        className="shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700 disabled:opacity-40"
                        onClick={() => void handlePreviewCommit(c)}
                      >
                        预览 / 回滚
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
