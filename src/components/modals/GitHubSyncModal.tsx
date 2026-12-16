import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Cloud, CloudDownload, CloudUpload,
  ExternalLink, Eye, EyeOff, FileDown, FileJson, FileUp, FolderOpen, FolderSync, HardDrive,
  History, KeyRound, LogOut, RefreshCw, RotateCcw, Save, ShieldAlert, ShieldCheck, Unplug, X,
} from 'lucide-react';
import type { GitHubCommitEntry } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { getDesktopApi, type DesktopBackupEntry } from '../../utils/desktopBridge';
import {
  isFileSystemAccessSupported, pickExistingLocalFile, pickNewLocalFile,
  summarizeWorkbenchJson, type NativeFileSystemFileHandle,
} from '../../utils/localFileSync';
import {
  computeContentHash, fetchVaultAtCommit, listVaultCommits,
  pullFromGitHubVault, pushToGitHubVault, verifyPrivateRepo,
} from '../../utils/githubSync';

interface GitHubSyncModalProps { onClose: () => void; initialTab?: 'local' | 'cloud' | 'history'; }
const BTN_PRIMARY = 'inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50';
const BTN_SECONDARY = 'inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const BTN_SMALL = 'inline-flex min-h-[28px] shrink-0 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 disabled:opacity-50';
const INPUT_CLS = 'min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none';
const PAT_URL = 'https://github.com/settings/personal-access-tokens/new';

const formatTime = (ts?: number | string | null) => {
  if (!ts) return '—';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};
const formatBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`);

export const GitHubSyncModal: React.FC<GitHubSyncModalProps> = ({ onClose, initialTab = 'local' }) => {
  const desktop = getDesktopApi();
  const fsSupported = isFileSystemAccessSupported();
  const getSt = () => useWorkbenchStore.getState();
  const confirmDialog = (opts: Parameters<ReturnType<typeof useDialogStore.getState>['confirm']>[0]) =>
    useDialogStore.getState().confirm(opts);

  const st = useWorkbenchStore(
    useShallow((s) => ({
      localFileStatus: s.localFileStatus, localFileName: s.localFileName, localFilePath: s.localFilePath,
      localBackupCount: s.localBackupCount, localFileLastSavedAt: s.localFileLastSavedAt, localFileError: s.localFileError,
      ghConfig: s.ghConfig, ghDirty: s.ghDirty, ghAutoSyncStatus: s.ghAutoSyncStatus, ghAutoSyncMessage: s.ghAutoSyncMessage,
    }))
  );

  const [tab, setTab] = useState<'local' | 'cloud' | 'history'>(initialTab);
  const fileFallbackRef = useRef<HTMLInputElement | null>(null);
  const [backups, setBackups] = useState<DesktopBackupEntry[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [dpapiAvailable, setDpapiAvailable] = useState(false);
  const [pendingBind, setPendingBind] = useState<{ handle: NativeFileSystemFileHandle; existingText: string; summary: ReturnType<typeof summarizeWorkbenchJson> } | null>(null);
  const [form, setForm] = useState(() => ({
    owner: st.ghConfig.owner, repo: st.ghConfig.repo, branch: st.ghConfig.branch, filePath: st.ghConfig.filePath,
    token: st.ghConfig.token, autoSync: Boolean(st.ghConfig.autoSync), ephemeralMode: st.ghConfig.ephemeralMode,
  }));
  const [showToken, setShowToken] = useState(false);
  const [commitNote, setCommitNote] = useState('');
  const [showPatGuide, setShowPatGuide] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflictState, setConflictState] = useState<{ message: string } | null>(
    st.ghAutoSyncStatus === 'conflict' ? { message: st.ghAutoSyncMessage || '检测到云端与本机存在版本冲突，请选择处理方式。' } : null
  );
  const [commits, setCommits] = useState<GitHubCommitEntry[]>([]);
  const [commitsLoading, setCommitsLoading] = useState(false);
  const [commitsError, setCommitsError] = useState<string | null>(null);
  const [previewCommit, setPreviewCommit] = useState<{ sha: string; message: string; jsonText: string; summary: ReturnType<typeof summarizeWorkbenchJson> } | null>(null);

  const runBusy = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const runCloudOp = (fn: () => Promise<void>) => runBusy(async () => { setVerifyMsg(null); setConflictState(null); await fn(); });

  const refreshDesktopBackups = useCallback(async () => {
    if (!desktop) return;
    setBackupsLoading(true);
    try { setBackups(await desktop.listBackups()); } finally { setBackupsLoading(false); }
  }, [desktop]);

  const buildCfg = (override?: Partial<typeof form>) => {
    const f = { ...form, ...override };
    return { ...getSt().ghConfig, owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || 'main', filePath: f.filePath.trim() || 'workbench-data.json', token: f.token.trim(), autoSync: Boolean(f.autoSync), ephemeralMode: Boolean(f.ephemeralMode) };
  };
  const persistForm = (override?: Partial<typeof form>) => { const next = buildCfg(override); getSt().setGhConfig(next); return next; };

  const loadCommitHistory = useCallback(async () => {
    setCommitsLoading(true); setCommitsError(null); setPreviewCommit(null);
    try { const res = await listVaultCommits(persistForm(), 20); if (res.ok) setCommits(res.commits); else setCommitsError(res.message); }
    finally { setCommitsLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useDialogStore.getState().current) { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (desktop) { void refreshDesktopBackups(); void desktop.isEncryptionAvailable().then(setDpapiAvailable).catch(() => setDpapiAvailable(false)); }
    if (initialTab === 'history' && st.ghConfig.token.trim()) void loadCommitHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportManualJson = async (prefix = 'resume-studio-backup') => {
    const json = getSt().exportBackupJson();
    const defaultFileName = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
    if (desktop) {
      const res = await desktop.saveFileDialog({ defaultFileName, filters: [{ name: 'JSON 备份文件', extensions: ['json'] }], contentText: json });
      if (res.ok) getSt().notify('已导出本机全量 JSON 备份');
      return;
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = defaultFileName; a.click(); URL.revokeObjectURL(url);
    getSt().notify('已导出全量 JSON 数据文件');
  };

  const handleDesktopRestoreBackup = async (entry: DesktopBackupEntry) => {
    const ok = await confirmDialog({
      title: '恢复本机历史备份',
      message: `确定恢复到备份「${entry.name}」（${formatTime(entry.mtimeMs)}，${formatBytes(entry.size)}）？恢复前会自动将当前数据额外备份至 .backups 目录。`,
      confirmLabel: '确认恢复',
    });
    if (!ok || !desktop) return;
    await runBusy(async () => {
      await desktop.createManualBackup(getSt().exportBackupJson(), 'pre-restore');
      if (await getSt().restoreDesktopBackup(entry.name)) await refreshDesktopBackups();
    });
  };

  const handleWebBindFile = async (mode: 'new' | 'existing') => {
    try {
      const picked = mode === 'new' ? await pickNewLocalFile('resume-studio-data.json') : await pickExistingLocalFile();
      if (!picked) return;
      if (picked.isNonEmpty) {
        setPendingBind({ handle: picked.handle, existingText: picked.existingText, summary: summarizeWorkbenchJson(picked.existingText) });
        return;
      }
      await getSt().bindLocalFileHandle(picked.handle, 'write_canvas');
    } catch (err) {
      getSt().notify(`文件操作失败：${err instanceof Error ? err.message : '未知错误'}`, { tone: 'error' });
    }
  };

  const handleVerifyRepo = () => runCloudOp(async () => {
    const res = await verifyPrivateRepo(persistForm());
    setVerifyMsg(res.ok ? { type: 'ok', text: `校验通过：${res.fullName} 为 Private 私有仓库（默认分支 ${res.defaultBranch}）。` } : { type: 'error', text: res.reason });
  });

  const handlePush = (force = false) => runCloudOp(async () => {
    const cfg = persistForm();
    const res = await pushToGitHubVault(cfg, getSt().exportBackupJson(), commitNote, { force });
    if (res.status === 'ok') {
      getSt().markGhSynced(res.sha, res.hash, res.committedAt);
      setCommitNote('');
      setVerifyMsg({ type: 'ok', text: `推送成功：已更新至 ${cfg.owner}/${cfg.repo}（SHA: ${res.sha.slice(0, 7)}）。` });
      getSt().notify('已将最新数据推送至私有云仓库');
    } else if (res.status === 'conflict') setConflictState({ message: res.message });
    else setVerifyMsg({ type: 'error', text: res.message });
  });

  const handlePull = () => runCloudOp(async () => {
    if (desktop) await desktop.createManualBackup(getSt().exportBackupJson(), 'pre-pull');
    const res = await pullFromGitHubVault(persistForm());
    if (res.status !== 'ok') { setVerifyMsg({ type: 'error', text: res.message }); return; }
    if (getSt().importBackupJson(res.jsonText)) {
      getSt().markGhSynced(res.sha, res.hash, Date.now());
      if (desktop || getSt().localFileStatus === 'synced') await getSt().flushToLocalFileNow();
      if (desktop) await refreshDesktopBackups();
      setVerifyMsg({ type: 'ok', text: `拉取成功（SHA: ${res.sha.slice(0, 7)}）${desktop ? '，拉取前已在 .backups 自动创建安全备份。' : '，支持 Ctrl+Z 撤销。'}` });
      getSt().notify('已从私有云拉取最新数据');
    }
  });

  const handleDisconnectCloud = async () => {
    const ok = await confirmDialog({
      title: '断开私有云连接',
      message: '确定清除本机保存的 GitHub 凭据并关闭自动同步？本机简历文件与云端私有仓库数据均不会被删除。',
      confirmLabel: '断开并清除凭据', danger: true,
    });
    if (!ok) return;
    if (desktop) await desktop.deleteSecret('github_sync_pat');
    setForm((p) => ({ ...p, token: '', autoSync: false }));
    setVerifyMsg(null); setConflictState(null); setCommits([]); setPreviewCommit(null);
    getSt().setGhConfig({ token: '', autoSync: false, lastSyncedSha: undefined, lastSyncedAt: undefined, lastSyncedHash: undefined });
    getSt().notify('已断开私有云连接并清除本地凭据');
  };

  const handleBurnExit = async () => {
    const ok = await confirmDialog({
      title: '清除本机临时数据并退出会话',
      message: st.ghDirty
        ? '警告：当前存在尚未推送至云端的本机改动。继续清除将移除临时缓存与登录凭据，未推送改动可能无法从云端恢复。建议先执行推送或导出 JSON 备份，确定仍要继续吗？'
        : '确定清除本机临时缓存、浏览器绑定与 GitHub 登录凭据并返回欢迎页？（不会删除云端仓库数据或本机已保存的备份）',
      confirmLabel: st.ghDirty ? '仍要清除并退出' : '确认清除并退出', danger: true,
    });
    if (!ok) return;
    await getSt().clearSessionAndBurnData();
    onClose();
  };

  const handlePreviewCommit = (entry: GitHubCommitEntry) => runBusy(async () => {
    const res = await fetchVaultAtCommit(buildCfg(), entry.sha);
    if (res.ok) setPreviewCommit({ sha: entry.sha, message: entry.message, jsonText: res.jsonText, summary: res.summary });
    else getSt().notify(`加载版本预览失败：${res.message}`, { tone: 'error' });
  });

  const handleRestoreCommit = async () => {
    if (!previewCommit) return;
    const ok = await confirmDialog({
      title: '恢复到云端历史版本',
      message: `确定恢复到提交「${previewCommit.message}」（${previewCommit.summary.resumeCount} 套简历、${previewCommit.summary.libraryCount} 块积木）？${desktop ? '恢复前会自动在本机 .backups 创建安全备份。' : '支持 Ctrl+Z 撤销。'}`,
      confirmLabel: '确认恢复',
    });
    if (!ok) return;
    await runBusy(async () => {
      if (desktop) await desktop.createManualBackup(getSt().exportBackupJson(), 'pre-cloud-restore');
      if (getSt().importBackupJson(previewCommit.jsonText)) {
        getSt().setGhConfig({ lastSyncedHash: computeContentHash(previewCommit.jsonText) });
        if (desktop || getSt().localFileStatus === 'synced') await getSt().flushToLocalFileNow();
        if (desktop) await refreshDesktopBackups();
        getSt().notify('已恢复至所选云端历史版本');
        onClose();
      }
    });
  };

  const displayBackupCount = desktop ? Math.max(backups.length, st.localBackupCount) : 0;
  const webStatusTone =
    st.localFileStatus === 'synced' || st.localFileStatus === 'saving' ? 'border-emerald-200 bg-emerald-50/60'
      : st.localFileStatus === 'needs-permission' ? 'border-amber-300 bg-amber-50/70'
        : st.localFileStatus === 'error' ? 'border-rose-300 bg-rose-50/60' : 'border-slate-200 bg-slate-50';
  const webStatusText =
    st.localFileStatus === 'synced' ? `已绑定本机文件：${st.localFileName}`
      : st.localFileStatus === 'saving' ? `正在写入：${st.localFileName}…`
        : st.localFileStatus === 'needs-permission' ? `已记忆文件「${st.localFileName}」，请点击恢复写入权限`
          : st.localFileStatus === 'unsupported' ? '当前浏览器不支持直连本机文件，可使用下方手动备份'
            : '尚未绑定本机 .json 文件（当前保存在浏览器本地缓存）';

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-labelledby="storage-sync-modal-title" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-xs text-slate-800 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4 w-4 shrink-0 text-slate-700" />
            <div>
              <h2 id="storage-sync-modal-title" className="text-sm font-semibold text-slate-900">本机数据与云端同步</h2>
              <p className="mt-0.5 text-xs text-slate-500">管理本机原子存储、自动滚动备份与 GitHub 私有仓库同步</p>
            </div>
          </div>
          <button type="button" aria-label="关闭窗口" className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>

        <div className="grid grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2">
          {([
            { id: 'local', label: '本机存储与备份', Icon: HardDrive },
            { id: 'cloud', label: '私有云同步', Icon: Cloud },
            { id: 'history', label: '云端历史版本', Icon: History },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id} type="button"
              className={`inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition ${tab === id ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80' : 'text-slate-600 hover:text-slate-900'}`}
              onClick={() => { setTab(id); if (id === 'history' && commits.length === 0 && form.token.trim()) void loadCommitHistory(); }}
            >
              <Icon className="h-3.5 w-3.5" /><span>{label}</span>
              {id === 'cloud' && st.ghDirty && <span className="h-2 w-2 rounded-full bg-amber-500" title="有未推送改动" />}
            </button>
          ))}
        </div>

        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {tab === 'local' && (desktop ? (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <CheckCircle2 className={`h-4 w-4 shrink-0 ${st.localFileStatus === 'error' ? 'text-rose-600' : 'text-emerald-600'}`} />
                    <span>{st.localFileStatus === 'saving' ? '正在原子写入磁盘…' : st.localFileStatus === 'error' ? '本机磁盘保存异常' : '本机原子存储已启用'}</span>
                  </div>
                  <span className="text-slate-500">最近保存：{formatTime(st.localFileLastSavedAt)} · 历史备份 {displayBackupCount} 份</span>
                </div>
                <div className="mt-2 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-700" title={st.localFilePath || st.localFileName || ''}>
                  {st.localFilePath || st.localFileName || '尚未初始化数据文件路径'}
                </div>
                {st.localFileError && <p className="mt-2 text-rose-700">错误详情：{st.localFileError}</p>}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" className={BTN_SECONDARY} onClick={() => void desktop.openDataFolder()}><FolderOpen className="h-3.5 w-3.5 text-slate-600" />打开所在文件夹</button>
                <button type="button" disabled={busy} className={BTN_SECONDARY} onClick={() => void runBusy(async () => { if (await getSt().openExistingDesktopDataFile()) await refreshDesktopBackups(); })}><FileJson className="h-3.5 w-3.5 text-slate-600" />打开已有 .json 数据文件</button>
                <button type="button" disabled={busy} className={BTN_SECONDARY} onClick={() => void runBusy(async () => { if (await getSt().changeDesktopDataDir()) await refreshDesktopBackups(); })}><FolderSync className="h-3.5 w-3.5 text-slate-600" />切换保存目录</button>
                <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => void runBusy(async () => { if (await getSt().flushToLocalFileNow()) { await refreshDesktopBackups(); getSt().notify('已立即保存并创建历史备份'); } })}><Save className="h-3.5 w-3.5" />立即保存并创建备份</button>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">自动滚动备份快照（.backups，共 {backups.length} 份）</span>
                  <button type="button" disabled={backupsLoading} className={BTN_SMALL} onClick={() => void refreshDesktopBackups()}><RefreshCw className={`h-3.5 w-3.5 ${backupsLoading ? 'animate-spin' : ''}`} />刷新列表</button>
                </div>
                {backups.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-6 text-center text-slate-500">
                    {backupsLoading ? '正在读取备份目录…' : '暂无历史备份快照，点击上方按钮可立即创建'}
                  </div>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                    {backups.map((b) => (
                      <div key={b.name} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-800">{b.name}</div>
                          <div className="mt-0.5 text-slate-500">{formatTime(b.mtimeMs)} · {formatBytes(b.size)}</div>
                        </div>
                        <button type="button" disabled={busy} className={BTN_SMALL} onClick={() => void handleDesktopRestoreBackup(b)}><RotateCcw className="h-3.5 w-3.5" />恢复此备份</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className={`rounded-lg border p-3.5 ${webStatusTone}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    {st.localFileStatus === 'synced' || st.localFileStatus === 'saving' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : st.localFileStatus === 'needs-permission' ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : <FileJson className="h-4 w-4 text-slate-500" />}
                    <span>{webStatusText}</span>
                  </div>
                  {st.localFileLastSavedAt && <span className="text-slate-600">最近写入：{formatTime(st.localFileLastSavedAt)}</span>}
                </div>
                {st.localFileError && <p className="mt-1.5 text-rose-700">错误详情：{st.localFileError}</p>}
                <p className="mt-1.5 leading-relaxed text-slate-600">绑定本机 .json 数据文件后，编辑修改会自动写入磁盘，清理浏览器缓存也不会丢失简历数据。</p>
              </div>

              {pendingBind && (
                <div className="rounded-lg border border-blue-300 bg-blue-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-blue-950"><ShieldAlert className="h-4 w-4 text-blue-600" />所选文件「{pendingBind.handle.name}」已有内容，请选择操作方向：</div>
                  <div className="mt-2 rounded-md border border-blue-200/80 bg-white px-3 py-2 text-slate-700">
                    {pendingBind.summary.valid ? (
                      <>
                        包含 <strong>{pendingBind.summary.resumeCount} 套简历</strong>、<strong>{pendingBind.summary.libraryCount} 块积木</strong>
                        {pendingBind.summary.appCount > 0 && <>、<strong>{pendingBind.summary.appCount} 条投递记录</strong></>}
                        <div className="mt-0.5 truncate text-slate-500">方案：{pendingBind.summary.resumeNames.join(' / ')}</div>
                      </>
                    ) : <span className="text-amber-700">该文件不是标准工作台格式，建议用当前工作台覆盖或取消重选。</span>}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {pendingBind.summary.valid && <button type="button" className={BTN_PRIMARY} onClick={async () => { await getSt().bindLocalFileHandle(pendingBind.handle, 'load_file', pendingBind.existingText); setPendingBind(null); }}>读取该文件覆盖当前工作台</button>}
                    <button type="button" className={BTN_SECONDARY} onClick={async () => { await getSt().bindLocalFileHandle(pendingBind.handle, 'write_canvas'); setPendingBind(null); }}>用当前工作台覆盖该文件</button>
                    <button type="button" className="ml-auto inline-flex min-h-[28px] items-center rounded-md px-2.5 text-xs text-slate-600 hover:bg-white/80" onClick={() => setPendingBind(null)}>取消</button>
                  </div>
                </div>
              )}

              {fsSupported && (
                <div className="grid grid-cols-2 gap-2.5">
                  {st.localFileStatus === 'needs-permission' && (
                    <button type="button" className="col-span-2 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700" onClick={() => void getSt().reauthorizeLocalFile()}>
                      <CheckCircle2 className="h-4 w-4" />恢复写入权限（{st.localFileName}）
                    </button>
                  )}
                  <button type="button" className={BTN_PRIMARY} onClick={() => void handleWebBindFile('new')}><Save className="h-3.5 w-3.5" />选择/新建本机 .json</button>
                  <button type="button" className={BTN_SECONDARY} onClick={() => void handleWebBindFile('existing')}><FolderOpen className="h-3.5 w-3.5" />打开已有本机 .json</button>
                  {st.localFileName && (
                    <>
                      <button type="button" disabled={st.localFileStatus !== 'synced'} className={BTN_SECONDARY} onClick={async () => { if (await getSt().flushToLocalFileNow()) getSt().notify(`已写入「${st.localFileName}」`); }}><Save className="h-3.5 w-3.5" />立即写入硬盘</button>
                      <button type="button" className={`${BTN_SECONDARY} hover:border-rose-300 hover:text-rose-700`} onClick={() => void getSt().unbindLocalFile()}><Unplug className="h-3.5 w-3.5" />解绑</button>
                    </>
                  )}
                </div>
              )}

              <div className="border-t border-slate-200 pt-3.5">
                <div className="mb-2 font-semibold text-slate-800">手动导出与恢复</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button type="button" className={BTN_SECONDARY} onClick={() => void exportManualJson('resume-studio-backup')}><FileDown className="h-3.5 w-3.5" />导出全量 .json 备份</button>
                  <button type="button" className={BTN_SECONDARY} onClick={() => fileFallbackRef.current?.click()}><FileUp className="h-3.5 w-3.5" />从 .json 文件恢复</button>
                </div>
                <input ref={fileFallbackRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => getSt().importBackupJson(String(r.result || '')); r.readAsText(f); e.target.value = ''; }} />
              </div>
            </>
          ))}

          {tab === 'cloud' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { val: true, title: '自动同步模式', desc: '启动软件自动检查云端新版、编辑停顿 5 秒自动静默推送、断网自动暂存并在连网后自动续传。' },
                  { val: false, title: '手动按需模式', desc: '平时完全离线保存在本机，随时点击下方按钮手动上传或拉取。' },
                ].map((m) => (
                  <label key={m.title} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition ${form.autoSync === m.val ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                    <input type="radio" name="cloud-sync-mode" checked={form.autoSync === m.val} onChange={() => { setForm((p) => ({ ...p, autoSync: m.val })); persistForm({ autoSync: m.val }); }} className="mt-0.5 h-3.5 w-3.5 accent-blue-600" />
                    <div><div className="font-semibold text-slate-900">{m.title}</div><p className="mt-0.5 leading-relaxed text-slate-600">{m.desc}</p></div>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {([
                  { k: 'owner', label: 'GitHub 用户名 (Owner)', ph: '你的 GitHub 用户名' },
                  { k: 'repo', label: '私有仓库名 (Repo · 强制 Private)', ph: 'resume-studio-vault' },
                  { k: 'branch', label: '分支 (Branch)', ph: 'main' },
                  { k: 'filePath', label: '云端文件路径 (FilePath)', ph: 'workbench-data.json' },
                ] as const).map((f) => (
                  <div key={f.k}>
                    <label className="mb-1 block font-medium text-slate-700">{f.label}</label>
                    <input type="text" value={form[f.k]} onChange={(e) => setForm((p) => ({ ...p, [f.k]: e.target.value }))} onBlur={() => persistForm()} placeholder={f.ph} className={`${INPUT_CLS} font-mono`} />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 font-medium text-slate-700"><KeyRound className="h-3.5 w-3.5 text-slate-500" />GitHub Fine-Grained PAT Token</label>
                    {desktop && dpapiAvailable && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 ring-1 ring-emerald-200"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />Windows 原生 DPAPI 加密保护</span>
                    )}
                  </div>
                  <button type="button" className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50" onClick={() => setShowPatGuide((v) => !v)}>
                    {showPatGuide ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}1 分钟申请最小权限 Token
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input type={showToken ? 'text' : 'password'} value={form.token} onChange={(e) => setForm((p) => ({ ...p, token: e.target.value }))} onBlur={() => persistForm()} placeholder="github_pat_..." className={`${INPUT_CLS} pr-9 font-mono`} />
                    <button type="button" aria-label={showToken ? '隐藏 Token' : '显示 Token'} className="absolute right-0.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={() => setShowToken((v) => !v)}>
                      {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button type="button" disabled={busy || (!form.token.trim() && !st.ghConfig.token)} className={`${BTN_SECONDARY} shrink-0 hover:border-rose-300 hover:text-rose-700`} onClick={() => void handleDisconnectCloud()}>
                    <Unplug className="h-3.5 w-3.5" />断开连接（清除凭据）
                  </button>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                  <input type="checkbox" checked={form.ephemeralMode} onChange={(e) => { const v = e.target.checked; setForm((p) => ({ ...p, ephemeralMode: v })); persistForm({ ephemeralMode: v }); }} className="h-3.5 w-3.5 accent-slate-900" />
                  <span>临时电脑：关闭软件自动清除凭据</span>
                </label>

                {showPatGuide && (
                  <ol className="list-decimal space-y-1 rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-7 pr-3 leading-relaxed text-slate-600">
                    <li>打开 <a href={PAT_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline" onClick={(e) => { if (desktop) { e.preventDefault(); void desktop.openExternal(PAT_URL); } }}>GitHub Fine-Grained PAT 创建页 <ExternalLink className="h-3 w-3" /></a></li>
                    <li>Repository access 选择 <strong>Only select repositories</strong>，仅勾选私有仓 <code className="rounded bg-white px-1 text-slate-800">{form.repo.trim() || 'resume-studio-vault'}</code></li>
                    <li>Repository permissions 仅将 <strong>Contents</strong> 设为 <strong>Read and write</strong>（其余保持 No access），生成后粘贴至上方。</li>
                  </ol>
                )}
              </div>

              {(verifyMsg || st.ghAutoSyncMessage) && (
                <div className={`rounded-lg border px-3 py-2 leading-relaxed ${verifyMsg?.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : !verifyMsg && (st.ghAutoSyncStatus === 'offline-pending' || st.ghAutoSyncStatus === 'conflict') ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
                  {verifyMsg ? verifyMsg.text : st.ghAutoSyncMessage}
                </div>
              )}

              {conflictState && (
                <div className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50/80 p-3.5">
                  <div className="flex items-start gap-2 font-semibold text-amber-950"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{conflictState.message}</span></div>
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => void handlePull()}><CloudDownload className="h-3.5 w-3.5" />先拉取云端</button>
                    <button type="button" disabled={busy} className={`${BTN_SECONDARY} border-rose-300 text-rose-700 hover:bg-rose-50`} onClick={() => void handlePush(true)}><CloudUpload className="h-3.5 w-3.5" />覆盖推送本机</button>
                    <button type="button" disabled={busy} className={BTN_SECONDARY} onClick={() => void exportManualJson('conflict-local-backup')}><FileDown className="h-3.5 w-3.5" />先导出本机 JSON 备份</button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">云端同步操作</span>
                  <span className="text-slate-500">上次同步：{formatTime(st.ghConfig.lastSyncedAt)}{st.ghConfig.lastSyncedSha ? ` (${st.ghConfig.lastSyncedSha.slice(0, 7)})` : ''}{st.ghDirty ? ' · 有未推送改动' : ''}</span>
                </div>
                <input type="text" value={commitNote} onChange={(e) => setCommitNote(e.target.value)} placeholder="可选提交备注（例如：更新某岗位定制简历与投递记录）" className={INPUT_CLS} />
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" disabled={busy} className={BTN_SECONDARY} onClick={() => void handleVerifyRepo()}><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />校验私库</button>
                  <button type="button" disabled={busy} className={`${BTN_SECONDARY} hover:border-blue-500 hover:text-blue-700`} onClick={() => void handlePull()}><CloudDownload className="h-3.5 w-3.5" />拉取云端</button>
                  <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => void handlePush(false)}><CloudUpload className="h-3.5 w-3.5" />立即推送</button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/40 px-3.5 py-2.5">
                <span className="text-rose-900">{st.ghDirty ? '存在未推送的本机改动，离开公用电脑前建议先推送或备份。' : '在公用电脑使用完毕后，可清除本机临时数据与凭据并返回欢迎页。'}</span>
                <button type="button" disabled={busy} className="inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-md bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50" onClick={() => void handleBurnExit()}>
                  <LogOut className="h-3.5 w-3.5" />清除本机临时数据并退出会话
                </button>
              </div>
            </>
          )}

          {tab === 'history' && (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">私有仓库最近 20 次提交记录</span>
                <button type="button" disabled={commitsLoading} className={BTN_SMALL} onClick={() => void loadCommitHistory()}><RefreshCw className={`h-3.5 w-3.5 ${commitsLoading ? 'animate-spin' : ''}`} />刷新历史</button>
              </div>
              {commitsError && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{commitsError}</div>}
              {previewCommit && (
                <div className="rounded-lg border border-blue-300 bg-blue-50/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">版本预览：{previewCommit.message} ({previewCommit.sha.slice(0, 7)})</span>
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => void handleRestoreCommit()}><RotateCcw className="h-3.5 w-3.5" />恢复此版本</button>
                  </div>
                  <div className="mt-1.5 text-slate-700">
                    包含 <strong>{previewCommit.summary.resumeCount} 套简历</strong> · <strong>{previewCommit.summary.libraryCount} 块积木</strong> · <strong>{previewCommit.summary.appCount} 条投递记录</strong>
                    {previewCommit.summary.resumeNames.length > 0 && <div className="mt-0.5 text-slate-600">方案列表：{previewCommit.summary.resumeNames.join(' / ')}</div>}
                  </div>
                </div>
              )}
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                {commits.length === 0 && !commitsLoading ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-10 text-center text-slate-500">请先在「私有云同步」配置仓库与 Token，再点击右上角「刷新历史」加载版本记录。</div>
                ) : commits.map((c) => (
                  <div key={c.sha} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${previewCommit?.sha === c.sha ? 'border-blue-400 bg-blue-50/40' : 'border-slate-200 bg-white'}`}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{c.message}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-slate-500">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">{c.shortSha}</code>
                        <span>{c.author}</span><span>{formatTime(c.date)}</span>
                      </div>
                    </div>
                    <button type="button" disabled={busy} className={BTN_SMALL} onClick={() => void handlePreviewCommit(c)}>预览 / 恢复</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
