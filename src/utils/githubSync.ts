import type { GitHubCommitEntry, GitHubSyncConfig } from '../types/resume';
import { summarizeWorkbenchJson } from './localFileSync';
import { getDesktopApi } from './desktopBridge';

const GH_META_KEY = 'resume_block_studio_gh_meta_v1';
const GH_TOKEN_LOCAL_KEY = 'resume_block_studio_gh_token_v1';
const GH_TOKEN_SESSION_KEY = 'resume_block_studio_gh_token_session_v1';
const GH_META_SESSION_KEY = 'resume_block_studio_gh_meta_session_v1';
const DPAPI_GH_TOKEN_KEY = 'github_sync_pat';

export const DEFAULT_GITHUB_CONFIG: GitHubSyncConfig = {
  owner: '',
  repo: 'resume-studio-vault',
  branch: 'main',
  filePath: 'workbench-data.json',
  token: '',
  ephemeralMode: false,
  autoSync: false,
};

/**
 * UTF-8 safe chunked Base64 encoding (handles large Chinese JSON without btoa errors or call-stack overflow).
 */
export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * UTF-8 safe Base64 decoding.
 */
export function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Fast deterministic FNV-1a 64-bit-like hex fingerprint for detecting unpushed local edits.
 */
export function computeContentHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function loadGitHubConfig(): GitHubSyncConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_GITHUB_CONFIG };
  try {
    // Check sessionStorage first (ephemeral public-computer mode)
    const sessionMetaRaw = window.sessionStorage.getItem(GH_META_SESSION_KEY);
    const sessionToken = window.sessionStorage.getItem(GH_TOKEN_SESSION_KEY) || '';
    if (sessionMetaRaw || sessionToken) {
      const parsed = sessionMetaRaw ? (JSON.parse(sessionMetaRaw) as Partial<GitHubSyncConfig>) : {};
      return {
        ...DEFAULT_GITHUB_CONFIG,
        ...parsed,
        token: sessionToken,
        ephemeralMode: true,
      };
    }

    const metaRaw = window.localStorage.getItem(GH_META_KEY);
    const localToken = getDesktopApi()
      ? ''
      : window.localStorage.getItem(GH_TOKEN_LOCAL_KEY) || '';
    const parsed = metaRaw ? (JSON.parse(metaRaw) as Partial<GitHubSyncConfig>) : {};
    return {
      ...DEFAULT_GITHUB_CONFIG,
      ...parsed,
      token: localToken,
      ephemeralMode: Boolean(parsed.ephemeralMode),
      autoSync: Boolean(parsed.autoSync),
    };
  } catch {
    return { ...DEFAULT_GITHUB_CONFIG };
  }
}

export async function loadGitHubTokenSecure(): Promise<string> {
  const desktop = getDesktopApi();
  if (!desktop) {
    return (
      window.sessionStorage.getItem(GH_TOKEN_SESSION_KEY) ||
      window.localStorage.getItem(GH_TOKEN_LOCAL_KEY) ||
      ''
    );
  }
  const secret = await desktop.getSecret(DPAPI_GH_TOKEN_KEY);
  if (secret) return secret;
  try {
    const legacy = window.localStorage.getItem(GH_TOKEN_LOCAL_KEY);
    if (legacy) {
      await desktop.setSecret(DPAPI_GH_TOKEN_KEY, legacy);
      window.localStorage.removeItem(GH_TOKEN_LOCAL_KEY);
      return legacy;
    }
  } catch {
    // ignore
  }
  return '';
}

/**
 * Persists GitHub config strictly honoring ephemeralMode & Windows DPAPI encryption:
 * - Desktop normal mode: Token encrypted via Windows DPAPI safeStorage (never plaintext!)
 * - Web normal mode: Token saved ONLY in browser localStorage (never in resume JSON files)
 * - Ephemeral mode: Token + meta saved ONLY in sessionStorage (auto-destroyed when closed)
 */
export function saveGitHubConfig(cfg: GitHubSyncConfig): void {
  if (typeof window === 'undefined') return;
  const desktop = getDesktopApi();
  const metaWithoutToken = {
    owner: cfg.owner.trim(),
    repo: cfg.repo.trim(),
    branch: cfg.branch.trim() || 'main',
    filePath: cfg.filePath.trim() || 'workbench-data.json',
    ephemeralMode: cfg.ephemeralMode,
    autoSync: Boolean(cfg.autoSync),
    lastSyncedSha: cfg.lastSyncedSha,
    lastSyncedAt: cfg.lastSyncedAt,
    lastSyncedHash: cfg.lastSyncedHash,
  };

  try {
    if (cfg.ephemeralMode) {
      window.localStorage.removeItem(GH_TOKEN_LOCAL_KEY);
      window.localStorage.removeItem(GH_META_KEY);
      if (desktop) void desktop.deleteSecret(DPAPI_GH_TOKEN_KEY);
      window.sessionStorage.setItem(GH_META_SESSION_KEY, JSON.stringify(metaWithoutToken));
      window.sessionStorage.setItem(GH_TOKEN_SESSION_KEY, cfg.token.trim());
    } else {
      window.sessionStorage.removeItem(GH_META_SESSION_KEY);
      window.sessionStorage.removeItem(GH_TOKEN_SESSION_KEY);
      window.localStorage.setItem(GH_META_KEY, JSON.stringify(metaWithoutToken));
      if (desktop) {
        window.localStorage.removeItem(GH_TOKEN_LOCAL_KEY);
        if (cfg.token.trim()) {
          void desktop.setSecret(DPAPI_GH_TOKEN_KEY, cfg.token.trim());
        } else {
          void desktop.deleteSecret(DPAPI_GH_TOKEN_KEY);
        }
      } else if (cfg.token.trim()) {
        window.localStorage.setItem(GH_TOKEN_LOCAL_KEY, cfg.token.trim());
      } else {
        window.localStorage.removeItem(GH_TOKEN_LOCAL_KEY);
      }
    }
  } catch {
    // ignore storage failures
  }
}

function ghHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export type VerifyRepoResult =
  | { ok: true; fullName: string; defaultBranch: string }
  | { ok: false; reason: string; isPublicViolation?: boolean };

/**
 * Hard privacy guard: MUST verify `repo.private === true` before saving config AND before EVERY push!
 */
export async function verifyPrivateRepo(config: GitHubSyncConfig): Promise<VerifyRepoResult> {
  const owner = config.owner.trim();
  const repo = config.repo.trim();
  const token = config.token.trim();

  if (!owner || !repo) {
    return { ok: false, reason: '请填写完整的 GitHub 用户名（owner）与私有仓库名（repo）' };
  }
  if (!token) {
    return { ok: false, reason: '请先填入拥有该私有仓 Contents 读写权限的 Fine-Grained PAT Token' };
  }

  let resp: Response;
  try {
    resp = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { headers: ghHeaders(token), cache: 'no-store' }
    );
  } catch (err) {
    return {
      ok: false,
      reason: `网络请求失败（当前可能离线或无法访问 GitHub API）：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }

  if (resp.status === 401) {
    return { ok: false, reason: 'Token 无效或已过期（HTTP 401），请重新检查 Fine-Grained PAT' };
  }
  if (resp.status === 403) {
    return { ok: false, reason: 'Token 权限不足或触发速率限制（HTTP 403），请确认已勾选 Contents 读写权限' };
  }
  if (resp.status === 404) {
    return { ok: false, reason: `未找到仓库 ${owner}/${repo}（HTTP 404），请确认仓库已创建且 Token 已授权访问该仓库` };
  }
  if (!resp.ok) {
    return { ok: false, reason: `GitHub API 返回异常状态 HTTP ${resp.status}` };
  }

  const data = (await resp.json()) as {
    private?: boolean;
    full_name?: string;
    default_branch?: string;
  };

  if (data.private !== true) {
    return {
      ok: false,
      isPublicViolation: true,
      reason: `⛔ 安全拦截：仓库「${data.full_name || `${owner}/${repo}`}」是公开仓库（Public）！严禁向公开仓上传真实简历隐私数据，请改用 Private 私有保险库。`,
    };
  }

  return {
    ok: true,
    fullName: data.full_name || `${owner}/${repo}`,
    defaultBranch: data.default_branch || 'main',
  };
}

async function fetchContentsTextByRef(
  config: GitHubSyncConfig,
  ref: string
): Promise<{ status: 'ok'; jsonText: string; sha: string } | { status: 'not_found' } | { status: 'error'; message: string }> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const path = config.filePath
    .trim()
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`;

  let resp: Response;
  try {
    resp = await fetch(url, { headers: ghHeaders(config.token), cache: 'no-store' });
  } catch (err) {
    return {
      status: 'error',
      message: `无法连接 GitHub：${err instanceof Error ? err.message : '网络异常'}`,
    };
  }

  if (resp.status === 404) {
    return { status: 'not_found' };
  }
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    return { status: 'error', message: `拉取失败 (HTTP ${resp.status}) ${errBody.slice(0, 120)}` };
  }

  const data = (await resp.json()) as {
    sha: string;
    content?: string;
    encoding?: string;
    git_url?: string;
  };

  if (data.content && data.encoding === 'base64') {
    return { status: 'ok', jsonText: base64ToUtf8(data.content), sha: data.sha };
  }

  // Fallback for files > 1MB using Git Blobs API
  if (data.sha) {
    const blobResp = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/blobs/${encodeURIComponent(data.sha)}`,
      { headers: ghHeaders(config.token), cache: 'no-store' }
    );
    if (blobResp.ok) {
      const blob = (await blobResp.json()) as { content?: string; encoding?: string };
      if (blob.content && blob.encoding === 'base64') {
        return { status: 'ok', jsonText: base64ToUtf8(blob.content), sha: data.sha };
      }
    }
  }

  return { status: 'error', message: '无法解码云端文件内容' };
}

export type PullVaultResult =
  | { status: 'ok'; jsonText: string; sha: string; hash: string }
  | { status: 'not_found'; message: string }
  | { status: 'error'; message: string };

export async function pullFromGitHubVault(config: GitHubSyncConfig): Promise<PullVaultResult> {
  const verify = await verifyPrivateRepo(config);
  if (!verify.ok) {
    return { status: 'error', message: verify.reason };
  }

  const res = await fetchContentsTextByRef(config, config.branch.trim() || 'main');
  if (res.status === 'not_found') {
    return {
      status: 'not_found',
      message: `私有仓中尚未创建 ${config.filePath}，可先点击「上传至私有云」完成首次备份。`,
    };
  }
  if (res.status === 'error') {
    return res;
  }

  return {
    status: 'ok',
    jsonText: res.jsonText,
    sha: res.sha,
    hash: computeContentHash(res.jsonText),
  };
}

export type PushVaultResult =
  | { status: 'ok'; sha: string; hash: string; committedAt: number }
  | { status: 'conflict'; message: string }
  | { status: 'error'; message: string; isPublicViolation?: boolean };

/**
 * On-demand manual Push to GitHub Private Vault.
 * Strictly enforces `private === true` before EVERY upload and detects 409 SHA conflicts cleanly.
 */
export async function pushToGitHubVault(
  config: GitHubSyncConfig,
  jsonText: string,
  commitMessage: string,
  options?: { force?: boolean }
): Promise<PushVaultResult> {
  // 1. Mandatory private-repo security gate before every push
  const verify = await verifyPrivateRepo(config);
  if (!verify.ok) {
    return {
      status: 'error',
      message: verify.reason,
      isPublicViolation: verify.isPublicViolation,
    };
  }

  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const branch = config.branch.trim() || 'main';
  const path = config.filePath
    .trim()
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;

  let shaToUse = config.lastSyncedSha;

  if (options?.force) {
    // Fetch latest remote SHA to overwrite cleanly
    const remote = await fetchContentsTextByRef(config, branch);
    if (remote.status === 'ok') {
      shaToUse = remote.sha;
    } else if (remote.status === 'not_found') {
      shaToUse = undefined;
    }
  } else if (!shaToUse) {
    // First push from this device: check if remote already has the file to prevent silent overwrite
    const remote = await fetchContentsTextByRef(config, branch);
    if (remote.status === 'ok') {
      return {
        status: 'conflict',
        message:
          '云端私有仓已存在更新版本的 workbench-data.json，当前设备尚未同步过该版本。请选择安全的冲突处理方案：',
      };
    }
  }

  const body: Record<string, string> = {
    message:
      commitMessage.trim() ||
      `chore(resume): sync workbench data (${new Date().toLocaleString('zh-CN')})`,
    content: utf8ToBase64(jsonText),
    branch,
  };
  if (shaToUse) {
    body.sha = shaToUse;
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'PUT',
      headers: {
        ...ghHeaders(config.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    return {
      status: 'error',
      message: `上传网络失败：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }

  if (resp.status === 409 || resp.status === 422) {
    return {
      status: 'conflict',
      message:
        '检测到多设备冲突（HTTP 409）：云端已有其他设备推送的新提交，SHA 不一致。请选择处理策略（绝不会静默覆盖）：',
    };
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return {
      status: 'error',
      message: `上传失败 (HTTP ${resp.status})：${errText.slice(0, 160)}`,
    };
  }

  const result = (await resp.json()) as { content?: { sha?: string } };
  const nextSha = result.content?.sha || shaToUse || '';
  return {
    status: 'ok',
    sha: nextSha,
    hash: computeContentHash(jsonText),
    committedAt: Date.now(),
  };
}

/**
 * Fetches recent commit history (up to 20 commits) for Time Machine rollback.
 */
export async function listVaultCommits(
  config: GitHubSyncConfig,
  limit = 20
): Promise<{ ok: true; commits: GitHubCommitEntry[] } | { ok: false; message: string }> {
  const verify = await verifyPrivateRepo(config);
  if (!verify.ok) {
    return { ok: false, message: verify.reason };
  }

  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const branch = encodeURIComponent(config.branch.trim() || 'main');
  const filePath = encodeURIComponent(config.filePath.trim() || 'workbench-data.json');

  try {
    const resp = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/commits?path=${filePath}&sha=${branch}&per_page=${limit}`,
      { headers: ghHeaders(config.token), cache: 'no-store' }
    );
    if (!resp.ok) {
      return { ok: false, message: `获取历史失败 (HTTP ${resp.status})` };
    }
    const list = (await resp.json()) as Array<{
      sha: string;
      commit?: {
        message?: string;
        author?: { name?: string; date?: string };
      };
    }>;

    const commits: GitHubCommitEntry[] = list.map((item) => ({
      sha: item.sha,
      shortSha: item.sha.slice(0, 7),
      message: item.commit?.message?.split('\n')[0] || '(无提交说明)',
      date: item.commit?.author?.date || '',
      author: item.commit?.author?.name || config.owner,
    }));
    return { ok: true, commits };
  } catch (err) {
    return {
      ok: false,
      message: `拉取历史失败：${err instanceof Error ? err.message : '网络异常'}`,
    };
  }
}

export async function fetchVaultAtCommit(
  config: GitHubSyncConfig,
  commitSha: string
): Promise<
  | {
      ok: true;
      jsonText: string;
      summary: ReturnType<typeof summarizeWorkbenchJson>;
    }
  | { ok: false; message: string }
> {
  const res = await fetchContentsTextByRef(config, commitSha);
  if (res.status !== 'ok') {
    return {
      ok: false,
      message: res.status === 'not_found' ? '该提交中不存在此数据文件' : res.message,
    };
  }
  return {
    ok: true,
    jsonText: res.jsonText,
    summary: summarizeWorkbenchJson(res.jsonText),
  };
}
