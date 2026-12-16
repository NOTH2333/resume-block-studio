import type {
  AnyBlock,
  AtomBlock,
  CardBlock,
  HeaderBlock,
  LibraryCategory,
  ResumeDocument,
  SectionBlock,
  WorkbenchPersistedData,
} from '../types/resume';
import { STYLE_PRESETS } from '../utils/pagination';
import { cloneAtomBlock, cloneCardBlock, cloneSectionBlock, createId } from '../utils/id';

export const SCHEMA_VERSION = 3;

/**
 * 100% fictional, sanitized public showcase seed data.
 * Real personal resume data is NEVER stored in the public source repo —
 * bind your local disk JSON file or pull from your GitHub Private Vault to load real data.
 */
export const DEFAULT_HEADER: HeaderBlock = {
  name: '林晨',
  homepageLabel: '作品集:',
  homepageUrl: 'https://example.com',
  showHomepage: true,
  syncAcrossResumes: true,
  metaItems: [
    { id: 'meta_grad', text: '2027 届本科' },
    { id: 'meta_city', text: '上海 / 苏州' },
    { id: 'meta_phone', text: '13800138000' },
    { id: 'meta_email', text: 'linchen@example.com' },
  ],
};

export const INITIAL_CATEGORIES: LibraryCategory[] = [
  { id: 'cat_sales', name: 'ToB 技术销售与大客户', color: '#0f172a' },
  { id: 'cat_presales', name: '政企售前与解决方案', color: '#1e40af' },
  { id: 'cat_growth', name: '海外增长与整合营销', color: '#047857' },
  { id: 'cat_proj', name: '商业项目与校园实践', color: '#b45309' },
  { id: 'cat_edu', name: '教育背景', color: '#6d28d9' },
  { id: 'cat_meta', name: '技能矩阵与自我评价', color: '#334155' },
];

// ============================================================
// L1 ATOMIC DEMO BLOCKS (Skills & Self-Eval)
// ============================================================

const atomSkillDomain: AtomBlock = {
  id: 'demo_atom_skill_domain',
  level: 'L1',
  kind: 'kv',
  lead: '行业与技术理解：',
  html: '熟悉电子元器件（MLCC、功率电感、MOSFET、电源管理 IC）基础选型与 <strong>BOM 拆解</strong>，能够阅读英文 Datasheet 并协同原厂 FAE 推进国产替代与 Design-in 试样导入。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', 'ToB销售', '半导体'],
  variantLabel: '技能 · 半导体技术选型',
};

const atomSkillSales: AtomBlock = {
  id: 'demo_atom_skill_sales',
  level: 'L1',
  kind: 'kv',
  lead: 'ToB 销售与大客户推进：',
  html: '具备从线索开发、技术交流、批量阶梯报价、商务谈判到合同回款的完整 B 端推进经验，熟练运用 <strong>CRM / ERP</strong> 与 <strong>Excel 阶梯报价模型</strong>管理客户漏斗与账期。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', 'ToB销售', '政企售前'],
  variantLabel: '技能 · B端销售与报价',
};

const atomSkillGrowth: AtomBlock = {
  id: 'demo_atom_skill_growth',
  level: 'L1',
  kind: 'kv',
  lead: '海外营销与内容增长：',
  html: '熟悉北美与欧洲社媒生态（TikTok、Instagram、YouTube）、<strong>KOL 达人建联</strong>、EDM 邮件营销与独立站（Shopify / Google Analytics）转化复盘。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', '海外营销', '数据工具'],
  variantLabel: '技能 · 海外增长与社媒',
};

const atomSkillDataAi: AtomBlock = {
  id: 'demo_atom_skill_data_ai',
  level: 'L1',
  kind: 'kv',
  lead: '数据分析与 AI 提效：',
  html: '熟练使用 Excel（透视表 / XLOOKUP）、SQL、Power BI 与 <strong>LLM / AIGC 工作流</strong>，能够搭建自动化竞品调研、方案草稿与多维表格项目看板，显著压缩响应周期。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', 'AI提效', '数据分析'],
  variantLabel: '技能 · 数据与AI工作流',
};

const atomSkillLang: AtomBlock = {
  id: 'demo_atom_skill_lang',
  level: 'L1',
  kind: 'kv',
  lead: '语言与荣誉：',
  html: '大学英语六级（CET-6 585），可流畅阅读英文技术文档与开展商务邮件沟通；获校级一等奖学金及全国大学生商业挑战赛省一等奖。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', '英语能力', '荣誉'],
  variantLabel: '技能 · 英语与荣誉',
};

const atomEvalSales: AtomBlock = {
  id: 'demo_atom_eval_sales',
  level: 'L1',
  kind: 'kv',
  lead: '技术与商务双向翻译能力：',
  html: '既能下沉一线拆解 BOM 参数与应用场景，又能算清毛利、账期与交付成本，擅长将复杂客户需求转化为可落地报价与解决方案。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['自我评价', 'ToB销售', '政企售前'],
  variantLabel: '自评 · 技术商务复合',
};

const atomEvalExecution: AtomBlock = {
  id: 'demo_atom_eval_exec',
  level: 'L1',
  kind: 'kv',
  lead: '高抗压结果导向与复盘习惯：',
  html: '具备多段从 0 到 1 开拓经历，习惯用漏斗数据与标准化 SOP 驱动业绩复利，面对冷启动与高频拒绝保持稳定节奏与高执行力。',
  listStyle: 'compact',
  categoryId: 'cat_meta',
  tags: ['自我评价', 'ToB销售', '海外营销'],
  variantLabel: '自评 · 高抗压执行力',
};

// ============================================================
// L2 EXPERIENCE CARDS (WITH MULTI-VARIANT FAMILIES)
// ============================================================

const cardEduV1: CardBlock = {
  id: 'demo_card_edu_v1',
  level: 'L2',
  org: '华东理工大学（示例高校）',
  role: '国际经济与贸易 · 本科',
  period: '2023.09 – 2027.06',
  presetMode: 'structured_v1',
  categoryId: 'cat_edu',
  tags: ['教育背景'],
  variantLabel: '教育 · 详版（含主修课程）',
  children: [
    {
      id: 'demo_edu_v1_1',
      level: 'L1',
      kind: 'summary',
      html: 'GPA <strong>3.72 / 4.0</strong>（专业前 12%）｜核心课程：商务数据分析、供应链管理、国际贸易实务、财务管理、市场营销学。',
      tags: ['教育背景'],
    },
  ],
};

const cardEduV2: CardBlock = {
  id: 'demo_card_edu_v2',
  level: 'L2',
  org: '华东理工大学（示例高校）',
  role: '国际经济与贸易 · 本科（GPA 3.72 / 专业前 12%）',
  period: '2023.09 – 2027.06',
  presetMode: 'compact_v2',
  categoryId: 'cat_edu',
  tags: ['教育背景'],
  variantLabel: '教育 · 单行极致紧凑',
  children: [],
};

// Internship 1: Semi Sales (2 variants: structured_v1 & compact_v2)
const cardChipSalesV1: CardBlock = {
  id: 'demo_card_chip_v1',
  level: 'L2',
  org: '华芯微电子科技有限公司（示例）',
  role: '半导体销售工程师实习生',
  period: '2026.03 – 2026.08',
  presetMode: 'structured_v1',
  categoryId: 'cat_sales',
  tags: ['ToB销售', '半导体', 'BOM选型'],
  variantLabel: '华芯销售 · 双段详版',
  children: [
    {
      id: 'demo_chip_v1_sum',
      level: 'L1',
      kind: 'summary',
      html: '面向华东工控与消费电子制造企业，独立负责被动件与电源器件线索开拓、BOM 替代选型、阶梯报价及订单交付回款全链路。',
      tags: ['ToB销售'],
    },
    { id: 'demo_chip_v1_sub1', level: 'L1', kind: 'sublabel', html: '核心工作', tags: [] },
    {
      id: 'demo_chip_v1_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '新客开发与分层经营：',
      html: '通过行业名录、电话陌拜与区域展会筛选工控及电源板客户，建立 A/B/C 分层跟进台账，对高潜客户制定周度技术拜访与送样计划。',
      listStyle: 'ordered',
      tags: ['ToB销售'],
    },
    {
      id: 'demo_chip_v1_b2',
      level: 'L1',
      kind: 'bullet',
      lead: 'BOM 拆解与国产替代导入：',
      html: '独立梳理客户 BOM 关键料号（MLCC、功率电感、MOSFET），联合原厂 FAE 完成耐压/温漂参数比对与试样验证，推动高性价比国产料号替代。',
      listStyle: 'ordered',
      tags: ['半导体', 'BOM选型'],
    },
    {
      id: 'demo_chip_v1_b3',
      level: 'L1',
      kind: 'bullet',
      lead: '阶梯报价与回款风控：',
      html: '搭建含批量阶梯、交期 MOQ 与账期资金成本的 Excel 报价模型，报价响应时效由 <strong>2 天缩短至 4 小时</strong>；全流程跟进对账开票与回款。',
      listStyle: 'ordered',
      tags: ['财务报价'],
    },
    { id: 'demo_chip_v1_sub2', level: 'L1', kind: 'sublabel', html: '关键结果', tags: [] },
    {
      id: 'demo_chip_v1_r1',
      level: 'L1',
      kind: 'metric',
      html: '6 个月独立开拓 <strong>18 家</strong>活跃制造客户并完成首单转化，累计实现签约营收 <strong>36.5 万元</strong>，单月峰值流水达 <strong>9.8 万元</strong>。',
      listStyle: 'ordered',
      tags: ['数据亮点'],
    },
    {
      id: 'demo_chip_v1_r2',
      level: 'L1',
      kind: 'metric',
      html: '推动 <strong>11 颗</strong>重点料号通过客户小批验证转量产，老客月均返单率稳定在 <strong>76%</strong>，应收账款 <strong>100% 按期回款</strong>。',
      listStyle: 'ordered',
      tags: ['数据亮点'],
    },
  ],
};

const cardChipSalesV2: CardBlock = {
  id: 'demo_card_chip_v2',
  level: 'L2',
  org: '华芯微电子科技有限公司（示例）',
  role: '半导体销售工程师实习生',
  period: '2026.03 – 2026.08',
  presetMode: 'compact_v2',
  categoryId: 'cat_sales',
  tags: ['ToB销售', '半导体', 'BOM选型'],
  variantLabel: '华芯销售 · 紧凑高密版',
  children: [
    {
      id: 'demo_chip_v2_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '客户开拓与分层转化：',
      html: '负责华东工控与消费电子客户全链路拓客，6 个月独立开发 <strong>18 家</strong>首单客户，累计完成营收 <strong>36.5 万元</strong>（单月峰值 <strong>9.8 万元</strong>），老客返单率 <strong>76%</strong>。',
      listStyle: 'compact',
      tags: ['ToB销售', '数据亮点'],
    },
    {
      id: 'demo_chip_v2_b2',
      level: 'L1',
      kind: 'bullet',
      lead: 'BOM 选型与国产替代：',
      html: '拆解客户 BOM 关键阻容感及分立器件参数，协同原厂 FAE 推进打样验证，推动 <strong>11 颗</strong>核心料号成功转量产并帮客户平均降本 <strong>14%</strong>。',
      listStyle: 'compact',
      tags: ['半导体', 'BOM选型'],
    },
    {
      id: 'demo_chip_v2_b3',
      level: 'L1',
      kind: 'bullet',
      lead: '报价提效与交付闭环：',
      html: '搭建含批量阶梯与账期成本的 Excel 测算表，报价周期由 <strong>2 天压至 4 小时</strong>；跟进交期、对账开票与催收，实现 <strong>100% 按期回款</strong>。',
      listStyle: 'compact',
      tags: ['财务报价'],
    },
  ],
};

// Internship 2: Gov / Enterprise Presales (2 variants)
const cardPresalesV1: CardBlock = {
  id: 'demo_card_presales_v1',
  level: 'L2',
  org: '星云数智科技有限公司（示例）',
  role: '政企售前解决方案实习生',
  period: '2025.09 – 2026.02',
  presetMode: 'structured_v1',
  categoryId: 'cat_presales',
  tags: ['政企售前', '招投标', '项目管理'],
  variantLabel: '星云售前 · 双段详版',
  children: [
    {
      id: 'demo_pre_v1_sum',
      level: 'L1',
      kind: 'summary',
      html: '深度参与华东政企园区智能化与工业巡检解决方案项目，承担现场需求调研、技术方案书撰写、招投标支持及交付进度管控。',
      tags: ['政企售前'],
    },
    { id: 'demo_pre_v1_sub1', level: 'L1', kind: 'sublabel', html: '核心工作', tags: [] },
    {
      id: 'demo_pre_v1_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '需求调研与方案输出：',
      html: '对接 <strong>6 家</strong>甲方业务与信息部门开展踏勘访谈，将非标业务诉求沉淀为结构化需求清单，独立撰写 <strong>4 份</strong>差异化技术方案与 Demo 演示 PPT。',
      listStyle: 'ordered',
      tags: ['政企售前'],
    },
    {
      id: 'demo_pre_v1_b2',
      level: 'L1',
      kind: 'bullet',
      lead: '招投标与跨团队交付协同：',
      html: '梳理 <strong>5 家</strong>主流友商能力矩阵支撑投标应答；用多维表格搭建硬件/算法供应商里程碑看板，推动接口联调与按期验收。',
      listStyle: 'ordered',
      tags: ['招投标', '项目管理'],
    },
    { id: 'demo_pre_v1_sub2', level: 'L1', kind: 'sublabel', html: '关键结果', tags: [] },
    {
      id: 'demo_pre_v1_r1',
      level: 'L1',
      kind: 'metric',
      html: '协助团队中标 <strong>2 个</strong>政企标杆项目（合同总额超 <strong>240 万元</strong>），标书初稿准备效率提升 <strong>45%</strong>，主导模块一次性通过甲方验收。',
      listStyle: 'ordered',
      tags: ['数据亮点'],
    },
  ],
};

const cardPresalesV2: CardBlock = {
  id: 'demo_card_presales_v2',
  level: 'L2',
  org: '星云数智科技有限公司（示例）',
  role: '政企售前解决方案实习生',
  period: '2025.09 – 2026.02',
  presetMode: 'compact_v2',
  categoryId: 'cat_presales',
  tags: ['政企售前', '招投标', '项目管理'],
  variantLabel: '星云售前 · 紧凑版',
  children: [
    {
      id: 'demo_pre_v2_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '政企调研与投标落地：',
      html: '深度调研 <strong>6 家</strong>政企甲方场景需求，输出 <strong>4 份</strong>定制技术方案与竞品对比矩阵，协助团队成功中标 <strong>2 个</strong>标杆项目（总额超 <strong>240 万元</strong>）。',
      listStyle: 'compact',
      tags: ['政企售前', '数据亮点'],
    },
    {
      id: 'demo_pre_v2_b2',
      level: 'L1',
      kind: 'bullet',
      lead: '交付看板与联调验收：',
      html: '搭建多维表格供应商进度看板管控关键接口节点，推动软硬件联调提速，核心交付模块 <strong>100% 一次验收通过</strong>。',
      listStyle: 'compact',
      tags: ['项目管理'],
    },
  ],
};

// Internship 3: Overseas Growth Marketing (2 variants)
const cardGrowthV1: CardBlock = {
  id: 'demo_card_growth_v1',
  level: 'L2',
  org: '光年出海品牌科技有限公司（示例）',
  role: '海外社媒与 KOL 增长实习生',
  period: '2025.05 – 2025.08',
  presetMode: 'compact_v2',
  categoryId: 'cat_growth',
  tags: ['海外营销', 'KOL营销', 'AI提效'],
  variantLabel: '光年出海 · 营销增长版',
  children: [
    {
      id: 'demo_gr_v1_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '北美 KOL 建联与转化：',
      html: '独立筛选并建联北美科技与户外垂类达人 <strong>120+ 位</strong>，撰写创意 Brief 并跟进 UGC 素材上线，累计撬动自然曝光 <strong>180W+</strong>，单场大促独立站转化率提升 <strong>28%</strong>。',
      listStyle: 'compact',
      tags: ['KOL营销', '数据亮点'],
    },
    {
      id: 'demo_gr_v1_b2',
      level: 'L1',
      kind: 'bullet',
      lead: 'EDM 营销与 AIGC 提效：',
      html: '协同策划大促 EDM 邮件触达链路（打开率 <strong>34%</strong>），引入 LLM 与图像工作流自动化产出多语种社媒素材，团队内容周产能提升 <strong>2.5 倍</strong>。',
      listStyle: 'compact',
      tags: ['海外营销', 'AI提效'],
    },
  ],
};

// Project Card
const cardCampusProj: CardBlock = {
  id: 'demo_card_proj_campus',
  level: 'L2',
  org: '高校科技社团商业化拓展专项（示例）',
  role: '项目负责人',
  period: '2024.09 – 2025.03',
  presetMode: 'compact_v2',
  categoryId: 'cat_proj',
  tags: ['地推管理', '项目经历', '数据亮点'],
  variantLabel: '校园拓展 · 紧凑版',
  children: [
    {
      id: 'demo_proj_b1',
      level: 'L1',
      kind: 'bullet',
      lead: '团队带教与 SOP 复制：',
      html: '组建 <strong>8 人</strong>校园拓展小组，沉淀《客户异议应答手册》与每日复盘模板，3 周拓展合作商家与社团赞助 <strong>14 家</strong>，项目总营收达 <strong>6.2 万元</strong>。',
      listStyle: 'compact',
      tags: ['地推管理', '数据亮点'],
    },
  ],
};

// ============================================================
// L3 SECTION MASTER BLOCKS
// ============================================================

const secEducationV1: SectionBlock = {
  id: 'demo_sec_edu_v1',
  level: 'L3',
  title: '教育背景',
  layout: 'single',
  categoryId: 'cat_edu',
  tags: ['教育背景'],
  variantLabel: '教育板块 · 标准版',
  items: [cloneCardBlock(cardEduV1, { setSourceFromId: true })],
};

const secEducationV2: SectionBlock = {
  id: 'demo_sec_edu_v2',
  level: 'L3',
  title: '教育背景',
  layout: 'single',
  categoryId: 'cat_edu',
  tags: ['教育背景'],
  variantLabel: '教育板块 · 紧凑版',
  items: [cloneCardBlock(cardEduV2, { setSourceFromId: true })],
};

const secSkillsSales: SectionBlock = {
  id: 'demo_sec_skills_sales',
  level: 'L3',
  title: '技能与荣誉',
  layout: 'single',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', 'ToB销售'],
  variantLabel: '技能板块 · ToB销售版',
  items: [
    cloneAtomBlock(atomSkillDomain, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillSales, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillDataAi, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillLang, { setSourceFromId: true }),
  ],
};

const secSkillsGrowth: SectionBlock = {
  id: 'demo_sec_skills_growth',
  level: 'L3',
  title: '技能与荣誉',
  layout: 'two-column',
  columnRatio: '50-50',
  categoryId: 'cat_meta',
  tags: ['技能矩阵', '海外营销'],
  variantLabel: '技能板块 · 双栏紧凑版',
  items: [
    cloneAtomBlock(atomSkillGrowth, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillSales, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillDataAi, { setSourceFromId: true }),
    cloneAtomBlock(atomSkillLang, { setSourceFromId: true }),
  ],
};

const secSelfEval: SectionBlock = {
  id: 'demo_sec_eval',
  level: 'L3',
  title: '自我评价',
  layout: 'single',
  categoryId: 'cat_meta',
  tags: ['自我评价'],
  variantLabel: '自评板块 · 标准版',
  items: [
    cloneAtomBlock(atomEvalSales, { setSourceFromId: true }),
    cloneAtomBlock(atomEvalExecution, { setSourceFromId: true }),
  ],
};

const DEMO_VARIANT_FAMILY_MAP: Record<string, { group: string; order: number }> = {
  demo_card_edu_v1: { group: 'vg_demo_edu', order: 1 },
  demo_card_edu_v2: { group: 'vg_demo_edu', order: 2 },
  demo_card_chip_v1: { group: 'vg_demo_chip', order: 1 },
  demo_card_chip_v2: { group: 'vg_demo_chip', order: 2 },
  demo_card_presales_v1: { group: 'vg_demo_presales', order: 1 },
  demo_card_presales_v2: { group: 'vg_demo_presales', order: 2 },
  demo_sec_edu_v1: { group: 'vg_demo_sec_edu', order: 1 },
  demo_sec_edu_v2: { group: 'vg_demo_sec_edu', order: 2 },
  demo_sec_skills_sales: { group: 'vg_demo_sec_skills', order: 1 },
  demo_sec_skills_growth: { group: 'vg_demo_sec_skills', order: 2 },
};

function applyDemoVariantMeta<T extends AnyBlock>(block: T): T {
  const key = block.sourceLibraryId || block.id;
  const meta = DEMO_VARIANT_FAMILY_MAP[key];
  if (meta) {
    if (!block.variantGroupId) block.variantGroupId = meta.group;
    if (block.variantOrder === undefined) block.variantOrder = meta.order;
  }
  return block;
}

/**
 * Non-destructively preserves existing variant metadata on user-loaded datasets
 * while attaching default demo family metadata to demo blocks.
 */
export function hydrateVariantMetadata(data: WorkbenchPersistedData): WorkbenchPersistedData {
  data.schemaVersion = SCHEMA_VERSION;
  data.libraryItems.forEach((item) => applyDemoVariantMeta(item));
  data.resumes.forEach((resume) => {
    resume.sections.forEach((sec) => {
      applyDemoVariantMeta(sec);
      sec.items.forEach((item) => {
        applyDemoVariantMeta(item);
        if (item.level === 'L2') {
          item.children.forEach((ch) => applyDemoVariantMeta(ch));
        }
      });
    });
  });
  return data;
}

export function createBlankHeader(): HeaderBlock {
  return {
    name: '',
    homepageLabel: '个人主页：',
    homepageUrl: '',
    showHomepage: false,
    syncAcrossResumes: false,
    phone: '',
    email: '',
    city: '',
    targetRole: '',
    educationTag: '',
    politicalStatus: '',
    certificates: '',
    metaItems: [
      { id: createId('meta'), text: '求职意向：目标岗位' },
      { id: createId('meta'), text: '所在城市' },
      { id: createId('meta'), text: '手机号码' },
      { id: createId('meta'), text: '联系邮箱' },
    ],
  };
}

export type StarterTemplateKind = 'blank' | 'campus' | 'experienced' | 'soe';

export function createStarterResume(
  name: string,
  template: StarterTemplateKind = 'blank'
): ResumeDocument {
  const cleanName = name.trim() || '我的简历';
  const baseHeader = createBlankHeader();
  if (template === 'campus') {
    baseHeader.metaItems = [
      { id: createId('meta'), text: '202X 届本科 / 硕士' },
      { id: createId('meta'), text: '意向城市' },
      { id: createId('meta'), text: '手机号码' },
      { id: createId('meta'), text: '联系邮箱' },
    ];
  } else if (template === 'soe') {
    baseHeader.metaItems = [
      { id: createId('meta'), text: '政治面貌' },
      { id: createId('meta'), text: '学历 / 专业' },
      { id: createId('meta'), text: '手机号码' },
      { id: createId('meta'), text: '联系邮箱' },
    ];
  }

  const sections: SectionBlock[] =
    template === 'blank'
      ? [
          {
            id: createId('l3'),
            level: 'L3',
            title: '教育背景',
            layout: 'single',
            items: [],
            tags: [],
          },
          {
            id: createId('l3'),
            level: 'L3',
            title: '实习 / 工作经历',
            layout: 'single',
            items: [],
            tags: [],
          },
          {
            id: createId('l3'),
            level: 'L3',
            title: '技能与荣誉',
            layout: 'single',
            items: [],
            tags: [],
          },
        ]
      : template === 'experienced'
        ? [
            {
              id: createId('l3'),
              level: 'L3',
              title: '工作经历',
              layout: 'single',
              items: [
                {
                  id: createId('l2'),
                  level: 'L2',
                  org: '公司名称',
                  role: '岗位名称',
                  period: '2023.06 – 至今',
                  presetMode: 'compact_v2',
                  tags: [],
                  children: [
                    {
                      id: createId('l1'),
                      level: 'L1',
                      kind: 'bullet',
                      lead: '核心职责与成果：',
                      html: '围绕业务目标推进关键项目落地，补充可量化结果数据。',
                      listStyle: 'compact',
                      tags: [],
                    },
                  ],
                },
              ],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: '核心项目',
              layout: 'single',
              items: [],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: '教育背景',
              layout: 'single',
              items: [],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: '专业技能',
              layout: 'single',
              items: [],
              tags: [],
            },
          ]
        : [
            {
              id: createId('l3'),
              level: 'L3',
              title: '教育背景',
              layout: 'single',
              items: [
                {
                  id: createId('l2'),
                  level: 'L2',
                  org: '毕业院校',
                  role: '专业 · 学历',
                  period: '202X.09 – 202X.06',
                  presetMode: 'compact_v2',
                  tags: [],
                  children: [
                    {
                      id: createId('l1'),
                      level: 'L1',
                      kind: 'summary',
                      html: 'GPA / 排名、主修课程与奖学金荣誉。',
                      tags: [],
                    },
                  ],
                },
              ],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: template === 'soe' ? '实习与社会实践' : '实习经历',
              layout: 'single',
              items: [],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: '项目与校园经历',
              layout: 'single',
              items: [],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: template === 'soe' ? '证书、技能与个人总结' : '技能与荣誉',
              layout: 'single',
              items: [],
              tags: [],
            },
          ];

  return {
    id: createId('resume'),
    name: cleanName,
    description:
      template === 'blank'
        ? '纯净空白简历方案'
        : template === 'campus'
          ? '校招通用结构模板'
          : template === 'soe'
            ? '国企 / 政企网申结构模板'
            : '社招通用结构模板',
    updatedAt: Date.now(),
    header: baseHeader,
    style: { ...STYLE_PRESETS.v2_compact },
    sections,
    isDemo: false,
  };
}

export function createInitialLibraryItems(): AnyBlock[] {
  const raw: AnyBlock[] = [
    secEducationV1,
    secEducationV2,
    secSkillsSales,
    secSkillsGrowth,
    secSelfEval,
    cardEduV1,
    cardEduV2,
    cardChipSalesV1,
    cardChipSalesV2,
    cardPresalesV1,
    cardPresalesV2,
    cardGrowthV1,
    cardCampusProj,
    atomSkillDomain,
    atomSkillSales,
    atomSkillGrowth,
    atomSkillDataAi,
    atomSkillLang,
    atomEvalSales,
    atomEvalExecution,
  ];
  return raw.map((item) => {
    const copy = JSON.parse(JSON.stringify(item)) as AnyBlock;
    copy.isDemo = true;
    return applyDemoVariantMeta(copy);
  });
}

function createInitialResumes(): ResumeDocument[] {
  const now = Date.now();

  const resumeSalesDetailed: ResumeDocument = {
    id: 'demo_resume_sales_v1',
    name: '示例 · 技术销售双段详版',
    description: '演示样板1：双段编号结构，点击任意经历卡可用老虎机原地切换紧凑变体',
    updatedAt: now,
    header: {
      ...DEFAULT_HEADER,
      metaItems: DEFAULT_HEADER.metaItems.map((m) => ({ ...m })),
    },
    style: { ...STYLE_PRESETS.v1_structured },
    sections: [
      cloneSectionBlock(secEducationV1, { setSourceFromId: true }),
      {
        id: 'demo_r1_sec_intern',
        level: 'L3',
        title: '实习经历',
        layout: 'single',
        categoryId: 'cat_sales',
        tags: ['ToB销售'],
        items: [
          cloneCardBlock(cardChipSalesV1, { setSourceFromId: true }),
          cloneCardBlock(cardPresalesV1, { setSourceFromId: true }),
        ],
      },
      {
        id: 'demo_r1_sec_proj',
        level: 'L3',
        title: '项目经历',
        layout: 'single',
        categoryId: 'cat_proj',
        tags: ['项目经历'],
        items: [cloneCardBlock(cardCampusProj, { setSourceFromId: true })],
      },
      cloneSectionBlock(secSkillsSales, { setSourceFromId: true }),
      cloneSectionBlock(secSelfEval, { setSourceFromId: true }),
    ],
  };

  const resumeCompact1Page: ResumeDocument = {
    id: 'demo_resume_compact_v2',
    name: '示例 · 一页紧凑高密版',
    description: '演示样板2：紧凑缩进 + 技能双栏，轻松适配一页 A4 矢量 PDF',
    updatedAt: now - 1000,
    header: {
      ...DEFAULT_HEADER,
      metaItems: DEFAULT_HEADER.metaItems.map((m) => ({ ...m })),
    },
    style: { ...STYLE_PRESETS.v2_compact },
    sections: [
      cloneSectionBlock(secEducationV2, { setSourceFromId: true }),
      {
        id: 'demo_r2_sec_intern',
        level: 'L3',
        title: '实习经历',
        layout: 'single',
        categoryId: 'cat_sales',
        tags: ['ToB销售', '海外营销'],
        items: [
          cloneCardBlock(cardChipSalesV2, { setSourceFromId: true }),
          cloneCardBlock(cardPresalesV2, { setSourceFromId: true }),
          cloneCardBlock(cardGrowthV1, { setSourceFromId: true }),
        ],
      },
      cloneSectionBlock(secSkillsGrowth, { setSourceFromId: true }),
      cloneSectionBlock(secSelfEval, { setSourceFromId: true }),
    ],
  };

  const resumePresalesFocus: ResumeDocument = {
    id: 'demo_resume_presales',
    name: '示例 · 政企售前专版',
    description: '演示多岗位定制与 Figma 鸟瞰 Diff 对比',
    updatedAt: now - 2000,
    header: {
      ...DEFAULT_HEADER,
      metaItems: DEFAULT_HEADER.metaItems.map((m) => ({ ...m })),
    },
    style: { ...STYLE_PRESETS.v2_compact },
    sections: [
      cloneSectionBlock(secEducationV1, { setSourceFromId: true }),
      {
        id: 'demo_r3_sec_intern',
        level: 'L3',
        title: '核心实习经历',
        layout: 'single',
        categoryId: 'cat_presales',
        tags: ['政企售前'],
        items: [
          cloneCardBlock(cardPresalesV1, { setSourceFromId: true }),
          cloneCardBlock(cardChipSalesV2, { setSourceFromId: true }),
        ],
      },
      cloneSectionBlock(secSkillsSales, { setSourceFromId: true }),
      cloneSectionBlock(secSelfEval, { setSourceFromId: true }),
    ],
  };

  const resumes = [resumeSalesDetailed, resumeCompact1Page, resumePresalesFocus].map((r) => ({
    ...r,
    isDemo: true,
    header: { ...r.header, syncAcrossResumes: false },
  }));
  return resumes;
}

export function createInitialSeedState(): WorkbenchPersistedData {
  const resumes = createInitialResumes();
  return hydrateVariantMetadata({
    schemaVersion: SCHEMA_VERSION,
    resumes,
    activeResumeId: resumes[0].id,
    libraryCategories: INITIAL_CATEGORIES.map((c) => ({ ...c })),
    libraryItems: createInitialLibraryItems(),
    globalHeader: {
      ...DEFAULT_HEADER,
      metaItems: DEFAULT_HEADER.metaItems.map((m) => ({ ...m })),
    },
    applications: [],
  });
}
