/**
 * 书签站共享工具：md 条目解析
 */

/** 解析一行 “- [标题](url) #标签 备注” → { title, url, desc, tags }；解析失败返回 null（兼容 CRLF 行尾） */
export function parseEntry(line) {
  const m = line.match(/^\s*-\s+\[([^\]]*)\]\((\S+?)\)(?:\s+(.*?))?\s*$/);
  if (!m) return null;
  const tags = [];
  const rest = [];
  for (const tok of (m[3] || '').split(/\s+/).filter(Boolean)) {
    // 纯数字（如标题里的 #1、#15885）不是标签，保留为备注原文
    if (/^#[\p{L}\p{N}]+$/u.test(tok) && /[^\p{N}]/u.test(tok.slice(1))) tags.push(tok.slice(1));
    else rest.push(tok);
  }
  return { title: m[1].trim(), url: m[2], desc: rest.join(' ').trim(), tags };
}

/** URL → 自动标签：GitHub/Gitee 仓库主页或 releases 页识别为开源项目（无需手写 #开源） */
export function autoTags(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'github.com' && u.hostname !== 'gitee.com') return [];
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return [];
    if (parts.length === 2 || parts[2] === 'releases') return ['开源'];
    return [];
  } catch {
    return [];
  }
}

/**
 * 从标题行取层级与名称：`###` 子分组 / `####` 四级 / `#####` 五级；非标题返回 null。
 * 更深的 `######` 不被识别，会连同其后条目并入最近的上一级分组。
 */
export function parseHeading(line) {
  const m = line.match(/^(#{3,5})\s+(.+?)\s*$/);
  return m ? { level: m[1].length, name: m[2].trim() } : null;
}

/** 提取去掉 www 的主机名，用于卡片域名备注 */
export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}
