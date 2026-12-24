/**
 * 出口 IP 检测 - Egern 原生小组件
 *
 * 显示当前出口 IPv4 / IPv6、位置、运营商、ASN、IP 类型与风险分。
 * 数据源（均免费、无需 Key）：
 *   - ip-api.com        出口 IPv4 + 中文位置 + ISP + proxy/hosting/mobile 标记
 *   - api.ipquery.io    风险分 risk_score + vpn/proxy/datacenter/tor 标记
 *   - api6.ipify.org    出口 IPv6（无 IPv6 出口时自动隐藏）
 *
 * 注意：小组件的请求会走 Egern 当前规则，显示的是这些接口域名
 * 实际命中的策略组出口。想测某个组，就把 ip-api.com 等域名
 * 用规则指到那个组，或临时切换默认组后刷新小组件。
 *
 * 环境变量：
 *   REFRESH_MINUTES  建议刷新间隔（分钟），默认 30
 */

const DEFAULT_REFRESH_MINUTES = 30;

export default async function (ctx) {
  const env = ctx.env || {};
  const family = ctx.widgetFamily || 'systemMedium';
  const refreshMinutes = clampInt(env.REFRESH_MINUTES, DEFAULT_REFRESH_MINUTES, 5, 720);
  const refreshAfter = new Date(Date.now() + refreshMinutes * 60000).toISOString();

  let info;
  try {
    info = await fetchInfo(ctx);
  } catch (e) {
    return renderError(String((e && e.message) || e).slice(0, 80), refreshAfter);
  }

  if (family === 'accessoryInline') return renderInline(info, refreshAfter);
  if (family === 'accessoryCircular') return renderCircular(info, refreshAfter);
  if (family === 'accessoryRectangular') return renderRectangular(info, refreshAfter);
  if (family === 'systemSmall') return renderSmall(info, refreshAfter);
  if (family === 'systemLarge' || family === 'systemExtraLarge') return renderLarge(info, refreshAfter);
  return renderMedium(info, refreshAfter);
}

// ---------- 数据 ----------

async function fetchInfo(ctx) {
  const ipApiUrl =
    'http://ip-api.com/json/?lang=zh-CN&fields=status,message,country,countryCode,regionName,city,isp,org,as,query,proxy,hosting,mobile';

  const [base, v6] = await Promise.all([
    getJson(ctx, ipApiUrl),
    getJson(ctx, 'https://api6.ipify.org?format=json').catch(() => null),
  ]);

  if (!base || base.status !== 'success' || !base.query) {
    throw new Error('出口查询失败' + (base && base.message ? '：' + base.message : ''));
  }

  let risk = null;
  try {
    const q = await getJson(ctx, 'https://api.ipquery.io/' + encodeURIComponent(base.query));
    if (q && q.risk) risk = q.risk;
  } catch (_) { /* 风险分拿不到就只显示基础信息 */ }

  const ipv6 = v6 && v6.ip && v6.ip.includes(':') ? v6.ip : null;

  return {
    ip: base.query,
    ipv6,
    country: base.country || '',
    countryCode: base.countryCode || '',
    region: base.regionName || '',
    city: base.city || '',
    isp: base.isp || base.org || '',
    org: base.org || '',
    asn: base.as || '',
    proxy: !!base.proxy,
    hosting: !!base.hosting,
    mobile: !!base.mobile,
    risk,
    time: timeNow(),
  };
}

async function getJson(ctx, url) {
  const resp = await ctx.http.get(url, { timeout: 8000 });
  return resp.json();
}

// ---------- 派生字段 ----------

function flagEmoji(cc) {
  if (!cc || cc.length !== 2) return '🌐';
  return String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
}

function place(info) {
  const parts = [info.country, info.region, info.city].filter(Boolean);
  // 去掉重复（如直辖市 region == city）
  return [...new Set(parts)].join(' · ') || '未知位置';
}

function ipType(info) {
  const r = info.risk || {};
  if (r.is_tor) return 'Tor 出口';
  if (info.mobile || r.is_mobile) return '移动网络';
  if (info.hosting || r.is_datacenter) return '机房 / 数据中心';
  if (info.proxy || r.is_proxy || r.is_vpn) return '代理 / VPN';
  return '住宅 / 宽带（推测）';
}

function riskView(info) {
  const score = info.risk && typeof info.risk.risk_score === 'number' ? info.risk.risk_score : null;
  if (score === null) return { score: null, label: '风险未知', color: '#8E8E93' };
  if (score < 25) return { score, label: '纯净', color: '#30D158' };
  if (score < 50) return { score, label: '低风险', color: '#64D2FF' };
  if (score < 75) return { score, label: '中风险', color: '#FF9F0A' };
  return { score, label: '高风险', color: '#FF453A' };
}

function flagsLine(info) {
  const r = info.risk || {};
  const on = [];
  if (info.hosting || r.is_datacenter) on.push('机房');
  if (info.proxy || r.is_proxy) on.push('代理');
  if (r.is_vpn) on.push('VPN');
  if (r.is_tor) on.push('Tor');
  if (info.mobile || r.is_mobile) on.push('移动');
  return on.length ? on.join(' · ') : '无标记';
}

function timeNow() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

// ---------- 样式 ----------

const C = {
  bg: { light: '#F2F6FC', dark: '#101623' },
  card: { light: '#FFFFFF', dark: '#1C2436' },
  text: { light: '#111318', dark: '#F5F7FA' },
  sub: { light: '#6B7280', dark: '#9AA5B5' },
  accent: '#0A84FF',
};

const t = (text, size, weight, color, extra) => ({
  type: 'text',
  text: String(text),
  font: { size, weight: weight || 'regular' },
  textColor: color || C.text,
  maxLines: 1,
  minScale: 0.6,
  ...(extra || {}),
});

const row = (children, gap) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  gap: gap == null ? 6 : gap,
  children,
});

const badge = (text, color) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  padding: [2, 8],
  borderRadius: 999,
  backgroundColor: color + '26',
  children: [t(text, 11, 'semibold', color)],
});

const root = (children, refreshAfter, padding) => ({
  type: 'widget',
  children,
  gap: 6,
  padding: padding == null ? 14 : padding,
  backgroundColor: C.bg,
  refreshAfter,
});

// ---------- 各尺寸 ----------

function renderSmall(info, refreshAfter) {
  const risk = riskView(info);
  return root([
    row([
      t(flagEmoji(info.countryCode), 15),
      t(info.country || '出口 IP', 13, 'semibold'),
      { type: 'spacer' },
      badge(risk.label, risk.color),
    ]),
    t(info.ip, 17, 'bold', C.text, { font: { size: 17, weight: 'bold', family: 'Menlo' } }),
    t([info.region, info.city].filter(Boolean).join(' ') || info.isp, 12, 'regular', C.sub),
    { type: 'spacer' },
    row([
      t(ipType(info), 11, 'medium', C.sub),
      { type: 'spacer' },
      t(info.time, 11, 'regular', C.sub),
    ]),
  ], refreshAfter);
}

function renderMedium(info, refreshAfter) {
  const risk = riskView(info);
  return root([
    row([
      t(flagEmoji(info.countryCode), 16),
      t(place(info), 14, 'semibold'),
      { type: 'spacer' },
      badge(risk.score === null ? risk.label : '风险 ' + risk.score + ' · ' + risk.label, risk.color),
    ]),
    t(info.ip, 24, 'bold', C.text, { font: { size: 24, weight: 'bold', family: 'Menlo' } }),
    row([
      t(info.isp || '未知运营商', 12, 'regular', C.sub),
      { type: 'spacer' },
      t(ipType(info), 12, 'medium', C.accent),
    ]),
    row([
      t(info.ipv6 ? 'IPv6 ' + info.ipv6 : '无 IPv6 出口', 11, 'regular', C.sub,
        { font: { size: 11, weight: 'regular', family: 'Menlo' } }),
      { type: 'spacer' },
      t('更新 ' + info.time, 11, 'regular', C.sub),
    ]),
  ], refreshAfter);
}

function renderLarge(info, refreshAfter) {
  const risk = riskView(info);
  const line = (k, v) => row([
    t(k, 13, 'regular', C.sub),
    { type: 'spacer' },
    t(v, 13, 'medium'),
  ]);
  return root([
    row([
      t(flagEmoji(info.countryCode), 18),
      t(place(info), 16, 'semibold'),
      { type: 'spacer' },
      badge(risk.score === null ? risk.label : '风险 ' + risk.score + ' · ' + risk.label, risk.color),
    ]),
    t(info.ip, 28, 'bold', C.text, { font: { size: 28, weight: 'bold', family: 'Menlo' } }),
    { type: 'spacer', length: 4 },
    line('类型', ipType(info)),
    line('运营商', info.isp || '未知'),
    line('组织', info.org || '未知'),
    line('ASN', info.asn || '未知'),
    line('标记', flagsLine(info)),
    line('IPv6', info.ipv6 || '无'),
    { type: 'spacer' },
    row([
      t('ip-api · ipquery', 11, 'regular', C.sub),
      { type: 'spacer' },
      t('更新 ' + info.time, 11, 'regular', C.sub),
    ]),
  ], refreshAfter, 16);
}

function renderRectangular(info, refreshAfter) {
  const risk = riskView(info);
  return {
    type: 'widget',
    gap: 2,
    padding: 6,
    refreshAfter,
    children: [
      row([
        t(flagEmoji(info.countryCode) + ' ' + (info.country || ''), 13, 'semibold'),
        { type: 'spacer' },
        t(risk.score === null ? risk.label : risk.score + ' ' + risk.label, 12, 'semibold', risk.color),
      ]),
      t(info.ip, 15, 'bold', C.text, { font: { size: 15, weight: 'bold', family: 'Menlo' } }),
      t(ipType(info) + ' · ' + (info.city || info.isp || ''), 11, 'regular', C.sub),
    ],
  };
}

function renderCircular(info, refreshAfter) {
  const risk = riskView(info);
  return {
    type: 'widget',
    gap: 0,
    padding: 4,
    refreshAfter,
    children: [
      t(flagEmoji(info.countryCode), 16, 'regular', C.text, { textAlign: 'center' }),
      t(risk.score === null ? '--' : String(risk.score), 20, 'bold', risk.color, { textAlign: 'center' }),
      t('风险分', 9, 'regular', C.sub, { textAlign: 'center' }),
    ],
  };
}

function renderInline(info, refreshAfter) {
  const risk = riskView(info);
  return {
    type: 'widget',
    refreshAfter,
    children: [
      t(flagEmoji(info.countryCode) + ' ' + info.ip +
        (risk.score === null ? '' : ' · 风险 ' + risk.score), 13, 'medium'),
    ],
  };
}

function renderError(msg, refreshAfter) {
  return root([
    row([
      { type: 'image', src: 'sf-symbol:wifi.exclamationmark', width: 16, height: 16, color: '#FF9F0A' },
      t('出口 IP 查询失败', 14, 'semibold'),
    ]),
    t(msg, 12, 'regular', C.sub, { maxLines: 3 }),
    t('检查代理连接后点小组件刷新', 11, 'regular', C.sub),
  ], refreshAfter);
}
