import React from 'react';
import { AlertTriangle, FolderOpen, RotateCcw, FilePlus2 } from 'lucide-react';
import type { DesktopBackupEntry } from '../../utils/desktopBridge';
import { getDesktopApi } from '../../utils/desktopBridge';

interface CorruptDataRecoveryModalProps {
  open: boolean;
  dataPath: string;
  corruptedPath?: string;
  error?: string;
  backups: DesktopBackupEntry[];
  onRestoreBackup: (backupName: string) => Promise<void>;
  onStartFresh: () => void;
}

export const CorruptDataRecoveryModal: React.FC<CorruptDataRecoveryModalProps> = ({
  open,
  dataPath,
  corruptedPath,
  error,
  backups,
  onRestoreBackup,
  onStartFresh,
}) => {
  if (!open) return null;
  const desktop = getDesktopApi();

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="corrupt-recovery-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="corrupt-recovery-title" className="text-sm font-bold text-slate-900">
              检测到本机数据文件异常，已自动隔离原文件
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              为防止覆盖丢失，软件没有自动重置你的数据。损坏文件已另存为副本，建议优先从下方最近自动备份中一键恢复。
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <div className="truncate">数据文件：{dataPath}</div>
          {corruptedPath && <div className="truncate text-amber-800">已备份副本：{corruptedPath}</div>}
          {error && <div className="text-rose-700">原因：{error}</div>}
        </div>

        <div className="mt-4">
          <div className="mb-1.5 text-xs font-semibold text-slate-800">
            可用自动滚动备份（共 {backups.length} 份）
          </div>
          {backups.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-500">
              当前目录暂无历史备份文件
            </div>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {backups.slice(0, 10).map((b) => (
                <div
                  key={b.name}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">{b.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(b.mtimeMs).toLocaleString('zh-CN')} · {(b.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    onClick={() => void onRestoreBackup(b.name)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    恢复此备份
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
          {desktop ? (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              onClick={() => void desktop.openDataFolder()}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              打开数据文件夹
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            onClick={onStartFresh}
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            跳过并新建空白工作台
          </button>
        </div>
      </div>
    </div>
  );
};
