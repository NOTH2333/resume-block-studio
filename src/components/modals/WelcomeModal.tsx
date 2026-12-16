import React from 'react';
import {
  Briefcase,
  Building2,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import type { StarterTemplateKind } from '../../data/demoSeedData';

interface WelcomeModalProps {
  open: boolean;
  onStartTemplate: (template: StarterTemplateKind) => void;
  onUseDemoData: () => void;
  onOpenExistingFile: () => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  open,
  onStartTemplate,
  onUseDemoData,
  onOpenExistingFile,
}) => {
  if (!open) return null;

  const cards: Array<{
    id: StarterTemplateKind;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'campus',
      title: '校招 / 实习简历',
      desc: '教育背景置顶 + 实习经历 + 项目与技能',
      icon: <GraduationCap className="h-5 w-5 text-blue-600" />,
    },
    {
      id: 'experienced',
      title: '社招 / 行业专版',
      desc: '工作经历置顶 + 核心项目 + 教育与技能',
      icon: <Briefcase className="h-5 w-5 text-indigo-600" />,
    },
    {
      id: 'soe',
      title: '国企 / 政企网申',
      desc: '含政治面貌、证书荣誉、社会实践结构',
      icon: <Building2 className="h-5 w-5 text-emerald-600" />,
    },
    {
      id: 'blank',
      title: '纯净空白简历',
      desc: '不含任何示例个人信息，自由搭建板块',
      icon: <FilePlus2 className="h-5 w-5 text-slate-600" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div>
          <h2 id="welcome-modal-title" className="text-lg font-bold text-slate-900">
            欢迎使用 Resume Block Studio
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            所有数据自动原子保存到你的本机磁盘，随时导出高清矢量 PDF。请选择开始方式：
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 hover:bg-blue-50/30"
              onClick={() => onStartTemplate(c.id)}
            >
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100">
                {c.icon}
              </div>
              <div className="text-sm font-semibold text-slate-900">{c.title}</div>
              <div className="mt-0.5 text-xs text-slate-500">{c.desc}</div>
            </button>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            onClick={onOpenExistingFile}
          >
            <FolderOpen className="h-4 w-4 text-slate-500" />
            打开已有本机数据文件 (.json)
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            onClick={onUseDemoData}
          >
            <Sparkles className="h-4 w-4 text-amber-300" />
            先体验示例简历与素材库
          </button>
        </div>
      </div>
    </div>
  );
};
