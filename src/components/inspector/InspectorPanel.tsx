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

  return (
    <aside className="no-print fixed inset-y-12 right-0 z-30 flex w-[296px] shrink-0 flex-col border-l border-slate-200 bg-white shadow-2xl lg:static lg:inset-auto lg:z-auto lg:w-[258px] lg:shadow-none xl:w-[296px]">
      {/* Triple Tabs: Block / Global / JD Radar */}
      <div className="flex items-center border-b border-slate-200 bg-slate-50 p-1 text-[11.5px] font-semibold">
        <div className="grid flex-1 grid-cols-3 gap-0.5">
          <button
            type="button"
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'block'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setInspectorTab('block')}
          >
            <Wrench className="h-3 w-3" />
            <span>属性</span>
            {selection && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />}
          </button>
          <button
            type="button"
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'global'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setInspectorTab('global')}
          >
            <Sliders className="h-3 w-3" />
            <span>排版</span>
          </button>
          <button
            type="button"
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'jd'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-indigo-700 hover:bg-indigo-50'
            }`}
            onClick={() => setInspectorTab('jd')}
          >
            <Target className="h-3 w-3" />
            <span>JD雷达</span>
            {jdAnalysis && inspectorTab !== 'jd' && (
              <span className="rounded bg-indigo-100 px-1 text-[9.5px] font-bold text-indigo-700">
                {jdAnalysis.overallScore}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          className="ml-1 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 lg:hidden"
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
