import type {
  AnyBlock,
  AtomBlock,
  CardBlock,
  JdAiConfig,
  JdAnalysisResult,
  JdBlockScore,
  JdKeywordItem,
  LibraryCategory,
  ResumeDocument,
  SectionBlock,
} from '../types/resume';
import { stripHtml } from './htmlSanitizer';
import { cloneAtomBlock, cloneCardBlock, createId } from './id';
import { STYLE_PRESETS, estimateBlockLines } from './pagination';

export interface DomainConcept {
  canonical: string;
  cluster: string;
  synonyms: string[];
}

/**
 * 8-track domain capability ontology with Chinese/English synonym matching.
 * Powers instant zero-config local JD matching & smart Lego auto-assembly.
 */
export const DOMAIN_ONTOLOGY: DomainConcept[] = [
  // 1. 电子元器件 / 半导体
  { canonical: 'BOM拆解与选型', cluster: '半导体/元器件', synonyms: ['bom', '物料清单', '选型', '料号', '参数比对', '替代料', '规格书', 'datasheet', 'pcn'] },
  { canonical: '国产替代', cluster: '半导体/元器件', synonyms: ['国产替代', '替代方案', '跨品牌替代', 'pin to pin', '风华', '国巨', '太诱', '厚声', '华科', '旺诠', '捷捷微电'] },
  { canonical: '被动件与分立器件', cluster: '半导体/元器件', synonyms: ['mlcc', '贴片电容', '贴片电阻', '电感', '功率电感', '二三极管', 'mosfet', 'tvs', 'esd', '合金电阻', '磁珠', '被动件', '分立器件', '阻容感', '电子元器件', '半导体', '芯片', '分销'] },
  { canonical: 'Design-in与FAE协同', cluster: '半导体/元器件', synonyms: ['design-in', 'design in', '产品导入', '试样', '打样', 'fae', '原厂', '可靠性验证', '试产', '量产', '转量产'] },
  { canonical: '交期与MOQ供应链', cluster: '半导体/元器件', synonyms: ['交期', '货期', 'moq', '备货', '缺货', '来料', '供应链', '上游渠道', '库存', '补货'] },

  // 2. ToB 销售与大客户
  { canonical: '客户开发与陌拜', cluster: 'ToB销售', synonyms: ['客户开发', '拓客', '获客', '陌拜', '电话拜访', '上门拜访', '展会', '线索', '新客', '首单', '开单'] },
  { canonical: '大客户与分层管理', cluster: 'ToB销售', synonyms: ['大客户', 'ka', '核心客户', '客户分层', '客户结构', '中小客户', '客情', '复购', '返单', '客单价', '留存'] },
  { canonical: '报价与毛利谈判', cluster: 'ToB销售', synonyms: ['报价', '议价', '阶梯报价', '批量阶梯', '毛利', '利润', '商务谈判', '条款谈判', '价格', '合同'] },
  { canonical: '订单交付与回款', cluster: 'ToB销售', synonyms: ['订单', '发货', '对账', '开票', '回款', '应收账款', '账期', '催收', '信用额度', '逾期', '流水', '履约'] },

  // 3. 政企与低空售前
  { canonical: '政企与大集团项目', cluster: '政企售前', synonyms: ['政企', '政府', '国企', '大集团', 'b端', 'g端', '标杆项目', '示范场景', '甲方'] },
  { canonical: '需求调研与解决方案', cluster: '政企售前', synonyms: ['售前', '解决方案', '需求调研', '需求清单', '研讨会', '踏勘', '访谈', '架构设计', '咨询方案', '业务调研'] },
  { canonical: '招投标与竞品对比', cluster: '政企售前', synonyms: ['招投标', '投标', '标书', '技术方案书', '竞品分析', '竞品对比', '友商', '差异化', 'demo', '演示'] },
  { canonical: '低空与无人机/GIS', cluster: '政企售前', synonyms: ['低空', '无人机', '巡检', '空域', '航线', '民航', 'gis', '缓冲区', '智能网联', '硬件', '算法'] },
  { canonical: '项目交付与接口联调', cluster: '政企售前', synonyms: ['交付', '验收', '进度看板', '供应商管理', '接口标准', '接口文档', '联调', '项目推进', '里程碑'] },

  // 4. 海外营销与增长
  { canonical: 'KOL/达人营销', cluster: '海外营销', synonyms: ['kol', 'koc', '红人', '达人', '网红', 'influencer', 'brief', 'ugc', '建联', '生态'] },
  { canonical: '海外社媒矩阵运营', cluster: '海外营销', synonyms: ['社媒', 'tiktok', 'instagram', 'facebook', 'youtube', 'twitter', 'x', '矩阵', '海外', '出海', '北美', '欧美', '澳洲', '增粉', '涨粉'] },
  { canonical: 'EDM与独立站转化', cluster: '海外营销', synonyms: ['edm', '邮件营销', 'shopify', '独立站', 'google analytics', 'ga', '点击率', '转化率', 'roi', '投放', '大促', '清仓', 'imc'] },
  { canonical: '品牌活动与展会推广', cluster: '海外营销', synonyms: ['活动策划', '展会', 'ces', 'campaign', '直播', 'giveaway', '曝光', '引流', '整合营销', '品牌传播'] },

  // 5. 渠道地推与团队管理
  { canonical: '地推与渠道拓展', cluster: '渠道地推', synonyms: ['地推', '扫楼', '渠道拓展', '校园', '流量池', '异议', '话术', '转化', '线下推广'] },
  { canonical: 'SOP沉淀与带教管理', cluster: '渠道地推', synonyms: ['sop', '标准化', '带教', '培训', '小组长', '团队', '目标拆解', '复制', '管理'] },

  // 6. 自媒体 IP 与商业化
  { canonical: '内容策略与爆款复盘', cluster: '内容IP', synonyms: ['小红书', '自媒体', 'ip', '选题', '脚本', '写稿', '拍摄', '剪辑', '复盘', '播放量', '互动率', '爆款', '内容生产', '用户洞察'] },
  { canonical: '商业化变现与PR合作', cluster: '内容IP', synonyms: ['变现', '商务合作', 'mcn', 'pr', '品牌方', '媒介', '商业化', '广告', '资源拓展'] },

  // 7. 财务与数据工具
  { canonical: '财务与成本测算', cluster: '财务数据', synonyms: ['财务', '成本核算', '毛利测算', '资金成本', '汇率', '周转率', '账龄', '测算模型', '预算'] },
  { canonical: 'Excel与数据分析工具', cluster: '财务数据', synonyms: ['excel', '数据透视表', 'vlookup', 'sql', 'power bi', 'tableau', 'crm', 'erp', '进销存', '飞书', '多维表格', 'ppt', 'powerpoint', '数据分析', '可视化'] },

  // 8. AI 提效与语言
  { canonical: 'AI工具与AIGC提效', cluster: 'AI提效', synonyms: ['ai', 'aigc', 'llm', '大模型', 'chatgpt', 'claude', 'gemini', 'deepseek', 'coze', 'comfyui', 'prompt', '工作流', '自动化'] },
  { canonical: '英语与跨文化沟通', cluster: '通用素质', synonyms: ['英语', 'cet-4', 'cet4', 'cet-6', 'cet6', '四级', '六级', '雅思', '托福', '英文', '跨文化', '沟通', '抗压', '执行力'] },

  // 9. 财会、审计、税务与风控（Wave 5 扩充）
  { canonical: '财务核算与总账报表', cluster: '财会审计', synonyms: ['总账', '财务报表', '合并报表', '凭证', '结账', '月结', '财务核算', '会计准则', '用友', '金蝶', 'sap'] },
  { canonical: '审计底稿与内控合规', cluster: '财会审计', synonyms: ['审计', '底稿', '函证', '抽凭', '穿行测试', '内控', '合规', '风控', '尽职调查', 'cpa', '初级会计', '中级会计', 'acca'] },
  { canonical: '税务筹划与预算分析', cluster: '财会审计', synonyms: ['税务', '报税', '增值税', '所得税', '发票', '预算管理', '经营分析', '财务分析', '现金流'] },

  // 10. 国企、政企综合与通用校招（Wave 5 扩充）
  { canonical: '公文写作与综合行政', cluster: '政企综合', synonyms: ['公文写作', '材料撰写', '汇报材料', '党建', '会议纪要', '督办', '档案管理', '制度汇编', '行政管理'] },
  { canonical: '产品研发与项目管理', cluster: '通用校招', synonyms: ['需求分析', 'prd', '原型设计', 'figma', '项目管理', 'pmp', '甘特图', '跨部门协作', '复盘总结', '用户研究'] },
];

export const SAMPLE_JDS: Array<{ label: string; title: string; text: string }> = [
  {
    label: '电子元器件大客户销售',
    title: '半导体/被动件大客户销售工程师',
    text: `岗位职责：
1. 负责华东区域电子制造、消费电子及工控行业客户开发，通过电话、陌拜及展会获取线索并完成首单转化；
2. 独立拆解客户 BOM，联合原厂 FAE 推进 MLCC、电阻、电感、MOSFET 等料号选型与国产替代，推动产品导入（Design-in）；
3. 负责询价、批量阶梯报价、毛利测算与商务谈判，协调交期、MOQ 与备货交付；
4. 跟踪订单执行、开票对账与应收账款回款，建立大客户分层维护机制提升复购。
任职要求：
1. 本科及以上学历，熟悉电子元器件（阻容感、二三极管等）基本参数，能阅读英文 Datasheet；
2. 必须具备较强的 B 端客户开发抗压能力与数据测算能力，熟练使用 Excel 与 CRM/ERP 系统；
3. 有元器件分销或 ToB 销售实习经验者优先。`,
  },
  {
    label: '海外社媒与 KOL 营销',
    title: '海外市场 / KOL 与内容增长专员',
    text: `岗位职责：
1. 负责北美、澳洲等海外市场 KOL / KOC 达人建联、Brief 撰写、UGC 素材验收与效果复盘；
2. 统筹 TikTok、Instagram、Facebook、YouTube 等海外社媒矩阵内容排期与涨粉增长；
3. 参与品牌大促 Campaign、CES 展会线上线下联动及 EDM 邮件营销全链路，基于 Shopify 与 Google Analytics 优化转化率；
4. 熟练运用 AI 工具（ChatGPT、ComfyUI 等）提升文案脚本与素材生产效率。
任职要求：
1. 熟悉海外社媒生态与内容复盘方法，有从 0 到 1 账号起号或小红书/自媒体爆款经验优先；
2. 具备良好的英语读写能力与商务谈判能力，擅长数据驱动迭代。`,
  },
  {
    label: '政企 / 低空售前解决方案',
    title: '政企售前解决方案工程师（低空/无人机方向）',
    text: `岗位职责：
1. 面向政府平台与大型集团客户，开展低空经济、无人机巡检等项目的业务需求调研、现场踏勘与需求清单化；
2. 负责行业政策标准研究与竞品对比分析，输出差异化软硬件一体化解决方案、技术方案书与 Demo 演示；
3. 深度支持招投标工作，配合商务团队推进合同签订、供应商进度管控、接口联调与项目按期验收回款。
任职要求：
1. 具备政企/大客户售前调研与标书撰写经验，逻辑清晰、PPT 与方案表达能力强；
2. 熟悉 GIS 空间分析、无人机或智能网联场景者优先，具备财务成本核算与报价意识加分。`,
  },
];

export function extractBlockPlainText(block: AnyBlock): string {
  if (block.level === 'L1') {
    if (block.kind === 'columns' && block.columns) {
      return [...block.columns[0], ...block.columns[1]]
        .map(extractBlockPlainText)
        .join(' ');
    }
    return `${block.lead || ''} ${stripHtml(block.html)} ${block.tags.join(' ')}`;
  }
  if (block.level === 'L2') {
    const head = `${block.org} ${block.role || ''} ${block.tags.join(' ')}`;
    return `${head} ${block.children.map(extractBlockPlainText).join(' ')}`;
  }
  return `${block.title} ${block.items.map(extractBlockPlainText).join(' ')}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'will', 'your', 'our',
  'are', 'not', 'but', 'can', 'all', 'one', 'two', 'more', 'other', 'about', 'into',
  'work', 'team', 'good', 'strong', 'plus', 'years', 'year', 'role', 'job', 'http',
  'https', 'www', 'com', 'etc', 'ability', 'skills', 'experience', 'preferred',
]);

const ZH_STOPWORDS = new Set([
  '岗位职责', '任职要求', '岗位要求', '工作职责', '职位描述', '工作内容', '加分项',
  '本科及以上', '大专及以上', '硕士及以上', '本科以上', '全日制本科', '统招本科',
  '相关专业', '相关经验', '优先考虑', '沟通能力', '团队合作', '抗压能力', '学习能力',
  '执行能力', '表达能力', '协调能力', '逻辑清晰', '责任心强', '工作热情', '积极主动',
  '良好沟通', '能够独立', '熟练使用', '熟练掌握', '具备较强', '具有一定', '负责公司',
  '日常工作', '其他工作', '领导交办', '跨部门沟通', '目标导向', '结果导向',
]);

/**
 * General-purpose cross-industry term-frequency fallback extractor (English/tech + CJK domain terms).
 * Ensures ANY non-preset industry JD (software, finance, medical, legal, PM, supply chain, etc.)
 * gets scored, highlighted, and matched accurately.
 */
function extractDynamicJdConcepts(
  jdText: string,
  alreadyCoveredSynonyms: Set<string>
): Array<{ concept: DomainConcept; weight: number; triggeredSynonyms: string[] }> {
  const lines = jdText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const termStats = new Map<string, { display: string; count: number; maxLineBoost: number }>();

  const recordTerm = (raw: string, lineBoost: number) => {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean.length < 2 || clean.length > 18) return;
    if (alreadyCoveredSynonyms.has(key)) return;
    if (/^\d+(?:\.\d+)?$/.test(clean)) return;
    if (EN_STOPWORDS.has(key) || ZH_STOPWORDS.has(clean)) return;

    const prev = termStats.get(key);
    if (prev) {
      prev.count += 1;
      prev.maxLineBoost = Math.max(prev.maxLineBoost, lineBoost);
    } else {
      termStats.set(key, { display: clean, count: 1, maxLineBoost: lineBoost });
    }
  };

  for (const line of lines) {
    const lineBoost = /必须|精通|核心|重点|负责/.test(line)
      ? 2.2
      : /熟悉|熟练|具备|优先|加分/.test(line)
        ? 1.5
        : 1.0;

    // 1. English / Tech tokens (e.g. Python, React, TypeScript, SAP, AWS, B2B, SaaS, C++, CI/CD)
    const enMatches = line.match(/[A-Za-z][A-Za-z0-9+#/.-]{1,17}/g) || [];
    for (const token of enMatches) {
      const cleaned = token.replace(/^[./-]+|[./-]+$/g, '');
      if (cleaned.length >= 2) recordTerm(cleaned, lineBoost * 1.15);
    }

    // 2. CJK domain noun chunks split by punctuation & generic recruitment verbs
    const zhChunks = line
      .replace(/[0-9a-zA-Z]+/g, ' ')
      .split(
        /[，,。；;：:、（）()【】\[\]《》""''/·\s|｜\-—~]+|(?:负责|参与|完成|推动|推进|进行|开展|协助|配合|支持|具备|具有|熟悉|熟练|掌握|精通|了解|能够|以及|或者|包括|通过|基于|针对|面向|结合|实现|提升|优化|建立|维护|管理|使用|运用|以上|以下|经验|能力|工作|相关|良好|较强|一定|优先|加分|必须|要求|职责|本科|硕士|学历|专业|公司|部门|日常|其他|各种|各类|等)/g
      )
      .map((s) => s.trim())
      .filter((s) => /^[\u4e00-\u9fa5]{2,8}$/.test(s));

    for (const chunk of zhChunks) {
      if (chunk.length <= 6) {
        recordTerm(chunk, lineBoost);
      } else {
        // Long 7-8 char chunk: keep first 4 & last 4 as candidate phrases
        recordTerm(chunk.slice(0, 4), lineBoost * 0.9);
        recordTerm(chunk.slice(-4), lineBoost * 0.9);
      }
    }
  }

  return Array.from(termStats.entries())
    .map(([key, stat]) => ({
      key,
      display: stat.display,
      score: stat.count * stat.maxLineBoost * (/^[A-Za-z]/.test(stat.display) ? 1.25 : 1.0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((item) => ({
      concept: {
        canonical: item.display,
        cluster: '通用岗位关键词',
        synonyms: [item.display],
      },
      weight: Math.min(5, Number((1.2 + item.score * 0.6).toFixed(1))),
      triggeredSynonyms: [item.display],
    }));
}

function computeJdConceptWeights(jdText: string): Array<{
  concept: DomainConcept;
  weight: number;
  triggeredSynonyms: string[];
}> {
  const lower = jdText.toLowerCase();
  const lines = lower.split(/\r?\n/);

  const results: Array<{
    concept: DomainConcept;
    weight: number;
    triggeredSynonyms: string[];
  }> = [];
  const coveredSynonyms = new Set<string>();

  for (const concept of DOMAIN_ONTOLOGY) {
    const triggered: string[] = [];
    let weight = 0;

    for (const syn of concept.synonyms) {
      if (lower.includes(syn.toLowerCase())) {
        triggered.push(syn);
        coveredSynonyms.add(syn.toLowerCase());
        let synWeight = 1;
        for (const line of lines) {
          if (!line.includes(syn.toLowerCase())) continue;
          if (/必须|精通|核心|重点|负责/.test(line)) {
            synWeight = Math.max(synWeight, 3);
          } else if (/熟悉|熟练|具备|优先|加分/.test(line)) {
            synWeight = Math.max(synWeight, 1.8);
          }
        }
        weight += synWeight;
      }
    }

    if (triggered.length > 0) {
      results.push({
        concept,
        weight: Math.min(8, Number(weight.toFixed(1))),
        triggeredSynonyms: triggered,
      });
    }
  }

  // Always augment with dynamic cross-industry terms not already covered by ontology
  const dynamicNeeded = results.length < 6 ? 12 : results.length < 12 ? 7 : 4;
  const dynamicTerms = extractDynamicJdConcepts(jdText, coveredSynonyms).slice(0, dynamicNeeded);

  return [...results, ...dynamicTerms]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 24);
}

function termMatchesText(textLower: string, term: string): boolean {
  const clean = term.trim().toLowerCase();
  if (!clean) return false;
  // Pure ASCII / short acronyms must match whole word boundaries (prevents `ai` matching `email`/`detail`)
  if (/^[a-z0-9.+#/-]+$/i.test(clean)) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(clean)}(?![a-z0-9])`, 'i');
    return re.test(textLower);
  }
  return textLower.includes(clean);
}

function findMatchedSynonymsInText(textLower: string, concept: DomainConcept): string[] {
  return concept.synonyms.filter((syn) => termMatchesText(textLower, syn));
}

/**
 * Runs instant local JD analysis against active resume + entire library.
 */
export function analyzeJdMatch(
  jdText: string,
  resume: ResumeDocument,
  libraryItems: AnyBlock[],
  options?: { customKeywords?: string[]; removedKeywords?: string[] }
): JdAnalysisResult {
  const cleanJd = jdText.trim();
  if (!cleanJd) {
    return {
      overallScore: 0,
      keywords: [],
      highlightTerms: [],
      libraryScores: {},
      canvasBlockScores: {},
      summaryNote: '粘贴任意岗位 JD 后，立即为你测算关键词覆盖度并推荐素材组合。',
    };
  }

  const removedSet = new Set((options?.removedKeywords || []).map((k) => k.toLowerCase()));
  let jdConcepts = computeJdConceptWeights(cleanJd).filter(
    (c) => !removedSet.has(c.concept.canonical.toLowerCase())
  );

  for (const rawCustom of options?.customKeywords || []) {
    const clean = rawCustom.trim();
    if (!clean || removedSet.has(clean.toLowerCase())) continue;
    if (jdConcepts.some((c) => c.concept.canonical.toLowerCase() === clean.toLowerCase())) continue;
    jdConcepts.unshift({
      concept: { canonical: clean, cluster: '手动补充', synonyms: [clean.toLowerCase()] },
      weight: 3.5,
      triggeredSynonyms: [clean],
    });
  }

  if (jdConcepts.length === 0) {
    return {
      overallScore: 0,
      keywords: [],
      highlightTerms: [],
      libraryScores: {},
      canvasBlockScores: {},
      summaryNote: '未识别到明显岗位关键词，可尝试粘贴完整职责要求或手动补充关键词。',
    };
  }

  // Collect visible canvas blocks with their plain text
  const canvasEntries: Array<{ id: string; textLower: string }> = [];
  for (const sec of resume.sections) {
    if (sec.hidden) continue;
    for (const item of sec.items) {
      if (item.hidden) continue;
      if (item.level === 'L2') {
        canvasEntries.push({
          id: item.id,
          textLower: extractBlockPlainText(item).toLowerCase(),
        });
        for (const child of item.children) {
          if (child.hidden) continue;
          canvasEntries.push({
            id: child.id,
            textLower: extractBlockPlainText(child).toLowerCase(),
          });
        }
      } else {
        canvasEntries.push({
          id: item.id,
          textLower: extractBlockPlainText(item).toLowerCase(),
        });
      }
    }
  }

  const fullResumeTextLower = canvasEntries.map((e) => e.textLower).join(' ');
  const libraryTextMap = new Map<string, string>();
  libraryItems.forEach((lib) => {
    libraryTextMap.set(lib.id, extractBlockPlainText(lib).toLowerCase());
  });

  // 1. Score each JD keyword item
  let totalWeight = 0;
  let matchedWeight = 0;
  const highlightSet = new Set<string>();

  const keywords: JdKeywordItem[] = jdConcepts.map(({ concept, weight }) => {
    totalWeight += weight;
    const matchedTerms = findMatchedSynonymsInText(fullResumeTextLower, concept);
    const matched = matchedTerms.length > 0;
    if (matched) {
      matchedWeight += weight;
      matchedTerms.forEach((t) => {
        if (t.length >= 2) highlightSet.add(t);
      });
    }

    const matchedBlockIds = canvasEntries
      .filter((entry) => findMatchedSynonymsInText(entry.textLower, concept).length > 0)
      .map((entry) => entry.id);

    const suggestedLibraryIds = libraryItems
      .filter((lib) => {
        const txt = libraryTextMap.get(lib.id) || '';
        return findMatchedSynonymsInText(txt, concept).length > 0;
      })
      .slice(0, 4)
      .map((lib) => lib.id);

    return {
      keyword: concept.canonical,
      cluster: concept.cluster,
      weight,
      matched,
      matchedTerms,
      matchedBlockIds,
      suggestedLibraryIds,
    };
  });

  const overallScore =
    totalWeight > 0 ? Math.min(100, Math.round((matchedWeight / totalWeight) * 100)) : 0;

  // 2. Score every library block (normalized 0 - 100)
  const scoreBlockText = (textLower: string): { score: number; matchedKeywords: string[] } => {
    let hitW = 0;
    const matchedKws: string[] = [];
    for (const { concept, weight } of jdConcepts) {
      const hits = findMatchedSynonymsInText(textLower, concept);
      if (hits.length > 0) {
        hitW += weight * (1 + Math.min(0.4, (hits.length - 1) * 0.15));
        matchedKws.push(concept.canonical);
      }
    }
    // Scale relative to top achievable single-block coverage (~45% of total JD weight = 100%)
    const denom = Math.max(4, totalWeight * 0.42);
    const score = Math.min(99, Math.round((hitW / denom) * 100));
    return { score, matchedKeywords: matchedKws };
  };

  const libraryScores: Record<string, JdBlockScore> = {};
  for (const lib of libraryItems) {
    const txt = libraryTextMap.get(lib.id) || '';
    const { score, matchedKeywords } = scoreBlockText(txt);
    libraryScores[lib.id] = { blockId: lib.id, score, matchedKeywords };
  }

  const canvasBlockScores: Record<string, JdBlockScore> = {};
  for (const entry of canvasEntries) {
    const { score, matchedKeywords } = scoreBlockText(entry.textLower);
    canvasBlockScores[entry.id] = { blockId: entry.id, score, matchedKeywords };
  }

  const hitCount = keywords.filter((k) => k.matched).length;
  const missCount = keywords.length - hitCount;
  const summaryNote =
    missCount === 0
      ? `太棒了！已覆盖全部 ${hitCount} 项核心岗位能力要求。`
      : `已命中 ${hitCount}/${keywords.length} 项核心能力，还有 ${missCount} 项可通过调换变体或补充库内积木提升匹配度。`;

  return {
    overallScore,
    keywords,
    highlightTerms: Array.from(highlightSet).sort((a, b) => b.length - a.length),
    libraryScores,
    canvasBlockScores,
    summaryNote,
  };
}

/**
 * Safely wraps JD matched terms in <mark class="jd-hl"> for display-only X-Ray heatmap
 * without touching HTML tags or mutating stored resume content.
 */
export function applyJdHeatmapToHtml(html: string, terms: string[]): string {
  if (!html || terms.length === 0) return html;
  const filtered = terms.filter((t) => t.trim().length >= 2).slice(0, 45);
  if (filtered.length === 0) return html;

  const parts = filtered.map((t) => {
    const escaped = escapeRegExp(t.trim());
    if (/^[a-z0-9.+#/-]+$/i.test(t.trim())) {
      return `(?<![a-z0-9])${escaped}(?![a-z0-9])`;
    }
    return escaped;
  });

  const pattern = new RegExp(`(${parts.join('|')})`, 'gi');
  // Split into HTML tags vs text chunks so we never corrupt attributes or tag names
  return html
    .split(/(<[^>]+>)/g)
    .map((chunk) => {
      if (chunk.startsWith('<')) return chunk;
      return chunk.replace(pattern, '<mark class="jd-hl">$1</mark>');
    })
    .join('');
}

export interface AutoAssembleResult {
  resume: ResumeDocument;
  explanation: string[];
  estimatedScore: number;
}

type CardBucket = 'education' | 'internship' | 'project' | 'campus';

function classifyCardBucket(
  card: CardBlock,
  categoryNameMap: Map<string, string>
): CardBucket {
  const catName = card.categoryId ? categoryNameMap.get(card.categoryId) || '' : '';
  const metaText = `${catName} ${card.tags.join(' ')} ${card.org} ${card.role || ''} ${card.variantLabel || ''}`;

  if (/教育背景|教育经历|学历|大学|学院|本科|硕士|研究生/.test(metaText) && !/协会|社团|创客|实验室/.test(metaText)) {
    return 'education';
  }
  if (/校园|社团|学生会|协会|创客|志愿|干事|部长/.test(metaText)) {
    return 'campus';
  }
  if (/项目经历|项目经验|竞赛|专项|课题|作品|创业|小红书|自媒体|地推/.test(metaText)) {
    return 'project';
  }
  if (/实习|工作|有限公司|集团|科技|电子|公司|销售|售前|运营|工程师|经理/.test(metaText)) {
    return 'internship';
  }
  return 'project';
}

function makeUniqueResumeName(baseName: string, existingNames: string[]): string {
  const set = new Set(existingNames);
  if (!set.has(baseName)) return baseName;
  let n = 2;
  while (set.has(`${baseName} #${n}`)) {
    n += 1;
  }
  return `${baseName} #${n}`;
}

/**
 * Fully dynamic, zero-hardcode Auto-Assemble algorithm:
 * Discovers ALL L2 cards & L1 skill/self-eval atoms across the entire library (grouped by
 * `variantGroupId || id`), auto-buckets by category/tags/metadata so any user-added or
 * imported experience automatically competes for optimal placement.
 */
export function buildAutoAssembledResume(
  jdTitle: string,
  jdText: string,
  targetPages: 1 | 2,
  baseResume: ResumeDocument,
  libraryItems: AnyBlock[],
  libraryCategories: LibraryCategory[] = [],
  existingResumeNames: string[] = []
): AutoAssembleResult {
  const analysis = analyzeJdMatch(jdText, baseResume, libraryItems);
  const explanation: string[] = [];

  const categoryNameMap = new Map<string, string>();
  libraryCategories.forEach((c) => categoryNameMap.set(c.id, c.name));

  const scoreOf = (id: string) => analysis.libraryScores[id]?.score ?? 0;

  // 1. Dynamically group ALL L2 cards in library by `variantGroupId || id`
  const cardGroups = new Map<string, CardBlock[]>();
  for (const item of libraryItems) {
    if (item.level !== 'L2') continue;
    const key = item.variantGroupId || item.id;
    const arr = cardGroups.get(key) || [];
    arr.push(item);
    cardGroups.set(key, arr);
  }

  const pickBestVariant = (candidates: CardBlock[]): CardBlock => {
    return [...candidates].sort((a, b) => {
      const sa = scoreOf(a.id);
      const sb = scoreOf(b.id);
      const la = estimateBlockLines(a);
      const lb = estimateBlockLines(b);
      if (targetPages === 1) {
        const rankA = sa - la * 2.2 + (a.presetMode === 'compact_v2' ? 12 : 0);
        const rankB = sb - lb * 2.2 + (b.presetMode === 'compact_v2' ? 12 : 0);
        return rankB - rankA;
      }
      return sb + lb * 0.35 - (sa + la * 0.35);
    })[0];
  };

  const buckets: Record<CardBucket, CardBlock[]> = {
    education: [],
    internship: [],
    project: [],
    campus: [],
  };

  for (const candidates of cardGroups.values()) {
    const best = pickBestVariant(candidates);
    const bucket = classifyCardBucket(best, categoryNameMap);
    buckets[bucket].push(best);
  }

  // Sort every bucket dynamically by JD match score descending
  buckets.internship.sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
  buckets.project.sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
  buckets.campus.sort((a, b) => scoreOf(b.id) - scoreOf(a.id));

  // Education: prefer compact on 1 page, detailed on 2 pages
  const eduCard =
    buckets.education.sort((a, b) =>
      targetPages === 1
        ? estimateBlockLines(a) - estimateBlockLines(b)
        : estimateBlockLines(b) - estimateBlockLines(a)
    )[0] || null;

  const pickedInterns =
    targetPages === 1 ? buckets.internship.slice(0, 3) : buckets.internship.slice(0, 4);
  const pickedProjects =
    targetPages === 1 ? buckets.project.slice(0, 1) : buckets.project.slice(0, 3);
  const pickedCampus =
    targetPages === 2
      ? buckets.campus.slice(0, 2)
      : pickedInterns.length + pickedProjects.length < 2
        ? buckets.campus.slice(0, 1)
        : [];

  if (pickedInterns[0]) {
    explanation.push(
      `全库动态竞选置顶最相关经历「${pickedInterns[0].org}」（匹配度 ${scoreOf(pickedInterns[0].id)}%，选用 ${pickedInterns[0].variantLabel || '最优变体'}）`
    );
  }
  if (pickedProjects[0]) {
    explanation.push(
      `入选最匹配项目「${pickedProjects[0].org}」（匹配度 ${scoreOf(pickedProjects[0].id)}%）`
    );
  }

  // 2. Dynamically curate Top L1 Skills (by tags or category name)
  const isSkillAtom = (b: AnyBlock): b is AtomBlock => {
    if (b.level !== 'L1' || b.kind === 'columns' || b.kind === 'sublabel') return false;
    const catName = b.categoryId ? categoryNameMap.get(b.categoryId) || '' : '';
    const meta = `${catName} ${b.tags.join(' ')} ${b.lead || ''}`;
    return /技能|荣誉|工具|证书|语言|技术栈/.test(meta) && !/自我评价|个人评价/.test(meta);
  };

  const isEvalAtom = (b: AnyBlock): b is AtomBlock => {
    if (b.level !== 'L1' || b.kind === 'columns' || b.kind === 'sublabel') return false;
    const catName = b.categoryId ? categoryNameMap.get(b.categoryId) || '' : '';
    const meta = `${catName} ${b.tags.join(' ')} ${b.lead || ''}`;
    return /自我评价|个人评价|个人优势|自评/.test(meta);
  };

  const dedupeBestAtoms = (atoms: AtomBlock[]) => {
    const bestByGroup = new Map<string, AtomBlock>();
    for (const atom of atoms) {
      const key = atom.variantGroupId || atom.id;
      const prev = bestByGroup.get(key);
      if (!prev || scoreOf(atom.id) > scoreOf(prev.id)) {
        bestByGroup.set(key, atom);
      }
    }
    return Array.from(bestByGroup.values()).sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
  };

  const curatedSkills = dedupeBestAtoms(libraryItems.filter(isSkillAtom)).slice(
    0,
    targetPages === 1 ? 4 : 5
  );
  if (curatedSkills.length > 0) {
    explanation.push(
      `精选 ${curatedSkills.length} 条高匹配技能积木（${curatedSkills.map((s) => (s.lead || '').replace(/[：:]$/, '') || '技能').join(' / ')}）`
    );
  }

  const curatedEval = dedupeBestAtoms(libraryItems.filter(isEvalAtom)).slice(
    0,
    targetPages === 1 ? 2 : 4
  );

  const sections: SectionBlock[] = [];

  if (eduCard) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '教育背景',
      layout: 'single',
      tags: ['教育背景'],
      items: [cloneCardBlock(eduCard, { setSourceFromId: true })],
    });
  }

  if (pickedInterns.length > 0) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '实习经历',
      layout: 'single',
      tags: ['实习经历'],
      items: pickedInterns.map((c) => cloneCardBlock(c, { setSourceFromId: true })),
    });
  }

  if (pickedProjects.length > 0) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '项目经历',
      layout: 'single',
      tags: ['项目经历'],
      items: pickedProjects.map((c) => cloneCardBlock(c, { setSourceFromId: true })),
    });
  }

  if (pickedCampus.length > 0) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '校园经历',
      layout: 'single',
      tags: ['校园经历'],
      items: pickedCampus.map((c) => cloneCardBlock(c, { setSourceFromId: true })),
    });
  } else if (targetPages === 1 && buckets.campus.length > 0) {
    explanation.push('1 页精简策略：已自动隐藏次要校园经历并选用紧凑变体，保留最高分核心经历');
  }

  if (curatedSkills.length > 0) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '技能与荣誉',
      layout: targetPages === 1 ? 'two-column' : 'single',
      columnRatio: '50-50',
      tags: ['技能矩阵'],
      items: curatedSkills.map((a) => cloneAtomBlock(a, { setSourceFromId: true })),
    });
  }

  if (curatedEval.length > 0) {
    sections.push({
      id: createId('l3'),
      level: 'L3',
      title: '自我评价',
      layout: 'single',
      tags: ['自我评价'],
      items: curatedEval.map((a) => cloneAtomBlock(a, { setSourceFromId: true })),
    });
  }

  const cleanRole = jdTitle.trim() || 'JD 定制版';
  const newResume: ResumeDocument = {
    id: createId('resume'),
    name: `🎯 ${cleanRole}`,
    description: `按 JD 动态全库拼装（${targetPages}页策略 · ${explanation[0] || ''}）`,
    updatedAt: Date.now(),
    header: JSON.parse(JSON.stringify(baseResume.header)),
    style:
      targetPages === 1
        ? { ...STYLE_PRESETS.one_page_tight }
        : { ...STYLE_PRESETS.v2_compact },
    sections,
  };

  // Re-evaluate final match score on the newly assembled resume and guarantee unique name!
  const finalAnalysis = analyzeJdMatch(jdText, newResume, libraryItems);
  const rawFinalName = `🎯 ${cleanRole} (${finalAnalysis.overallScore}分)`;
  newResume.name = makeUniqueResumeName(rawFinalName, existingResumeNames);

  return {
    resume: newResume,
    explanation,
    estimatedScore: finalAnalysis.overallScore,
  };
}

/**
 * Optional BYOK AI Polish helper (only called when user explicitly enables & configures an API key).
 */
export async function requestAiMissingKeywordAdvice(
  jdText: string,
  missingKeywords: string[],
  resumeSummary: string,
  aiConfig: JdAiConfig
): Promise<string> {
  if (!aiConfig.enabled || !aiConfig.apiKey.trim()) {
    throw new Error('未启用或未填写 AI API Key');
  }
  const endpoint = `${aiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: aiConfig.model || 'gpt-4o-mini',
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            '你是资深校招简历顾问。严禁编造经历或虚假数据，只能基于候选人已有真实经历，给出3条精炼的中文措辞微调建议，帮助自然补齐JD缺失关键词。',
        },
        {
          role: 'user',
          content: `目标JD：\n${jdText.slice(0, 1500)}\n\n当前缺失关键词：${missingKeywords.join('、')}\n\n候选人现有简历摘要：\n${resumeSummary.slice(0, 2000)}`,
        },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`AI 接口返回状态 ${resp.status}`);
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '未返回建议内容';
}
