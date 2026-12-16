import React from 'react';
import { Sliders, Target, Wrench, X } from 'lucide-react';
import type { ResumeDocument } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { BlockInspector } from './BlockInspector';
import { GlobalStylePanel } from './GlobalStylePanel';
import { JdRadarPanel } from '../jd/JdRadarPanel';

interface InspectorPanelProps {
  resume: ResumeDocument;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({ resume }) => {
  const inspectorTab = useWorkbenchStore((s) => s.inspectorTab);
  const setInspectorTab = useWorkbenchStore((s) => s.setInspectorTab);
  const toggleRightSidebar = useWorkbenchStore((s) => s.toggleRightSidebar);
  const selection = useWorkbenchStore((s) => s.selection);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const width = useWorkbenchStore((s) => s.rightSidebarWidth);

  return (
    <aside
      style={{ width: `${width}px` }}
      className="no-print fixed bottom-[26px] right-0 top-[38px] z-30 flex shrink-0 flex-col border-l border-slate-200 bg-white shadow-xl lg:static lg:z-auto lg:shadow-none"
    >
      {/* Calm 3-Tab Header: 排版 / 属性 / 关键词 */}
      <div className="flex items-center border-b border-slate-200 bg-[#f8fafc] p-1 text-[12px] font-medium">
        <div className="grid flex-1 grid-cols-3 gap-0.5">
          <button
            type="button"
            className={`flex h-7 items-center justify-center gap-1 rounded-md transition ${
              inspectorTab === 'global'
                ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            onClick={() => setInspectorTab('global')}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>排版</span>
          </button>
          <button
            type="button"
            className={`flex h-7 items-center justify-center gap-1 rounded-md transition ${
              inspectorTab === 'block'
                ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            onClick={() => setInspectorTab('block')}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>属性</span>
            {selection && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />}
          </button>
          <button
            type="button"
            className={`flex h-7 items-center justify-center gap-1 rounded-md transition ${
              inspectorTab === 'jd'
                ? 'bg-slate-900 font-semibold text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            onClick={() => setInspectorTab('jd')}
          >
            <Target className="h-3.5 w-3.5" />
            <span>匹配</span>
            {jdAnalysis && inspectorTab !== 'jd' && (
              <span className="rounded bg-blue-50 px-1 text-[10px] font-semibold text-blue-700">
                {jdAnalysis.overallScore}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          className="ml-1 flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 lg:hidden"
          title="收起右侧栏"
          aria-label="收起右侧栏"
          onClick={() => toggleRightSidebar(false)}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="studio-scroll flex-1 overflow-y-auto">
        {inspectorTab === 'block' ? (
          <BlockInspector resume={resume} />
        ) : inspectorTab === 'global' ? (
          <GlobalStylePanel resume={resume} />
        ) : (
          <JdRadarPanel resume={resume} />
        )}
      </div>
    </aside>
  );
};
