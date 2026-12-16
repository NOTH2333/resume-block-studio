import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '界面渲染遇到未预期异常',
    };
  }

  handleExportRaw = () => {
    try {
      const raw = window.localStorage.getItem('resume_block_studio_data_v1') || '{}';
      const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `resume-emergency-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#eef1f5] p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="text-base font-bold text-slate-900">工作台遇到意外错误</div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            你的简历数据仍然安全保存在本机文件中。你可以先导出紧急备份，再重新加载界面。
          </p>
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-mono text-[11px] text-rose-800">
            {this.state.errorMessage}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              onClick={this.handleExportRaw}
            >
              导出本地原始备份
            </button>
            <button
              type="button"
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              onClick={() => window.location.reload()}
            >
              重新加载工作台
            </button>
          </div>
        </div>
      </div>
    );
  }
}
