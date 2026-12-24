/**
 * 出口 IP 检测 - Egern 原生小组件 v3
 *
 * 显示指定策略组（或默认规则出口）的 IPv4 / IPv6、位置、运营商、
 * ASN、IP 类型与风险分。主屏小/中/大、锁屏矩形/圆形/内联均适配。
 *
 * 数据源（均免费、无需 Key）：
 *   - ip-api.com        出口 IPv4 + 中文位置 + ISP + proxy/hosting/mobile 标记
 *   - api.ipquery.io    风险分 risk_score + vpn/proxy/datacenter/tor 标记
 *   - api6.ipify.org    出口 IPv6（无 IPv6 出口时自动隐藏）
 *
 * 环境变量（在模块 Env 里填）：
 *   POLICY            要测试的策略组或节点名，如 PROXY / VPS / CF / DIRECT。
 *                     留空 = 按当前规则走。名字必须与配置里完全一致。
 *   POLICY2           可选，第二个要对比的策略组/节点名。
 *                     填了之后中/大尺寸底部会多一行它的出口摘要。
 *   REFRESH_MINUTES   建议刷新间隔（分钟），默认 30
 */

const DEFAULT_REFRESH_MINUTES = 30;

export default async function (ctx) {
  const env = ctx.env || {};
  const family = ctx.widgetFamily || 'systemMedium';
  const refreshMinutes = clampInt(env.REFRESH_MINUTES, DEFAULT_REFRESH_MINUTES, 5, 720);
  const refreshAfter = new Date(Date.now() + refreshMinutes * 60000).toISOString();
  const policy = clean(env.POLICY);
  const policy2 = clean(env.POLICY2);

  let info;
  try {
    info = await fetchInfo(ctx, policy);
  } catch (e) {
    return renderError(policy, String((e && e.message) || e).slice(0, 80), refreshAfter);
  }
  info.policy = policy;

  if (policy2 && (family === 'systemMedium' || family === 'systemLarge' || family === 'systemExtraLarge')) {
    try {
      const second = await fetchInfo(ctx, policy2, true);
      second.policy = policy2;
      info.second = second;
    } catch (_) {
      info.second = { policy: policy2, error: true };
    }
  }

  if (family === 'accessoryInline') return renderInline(info, refreshAfter);
  if (family === 'accessoryCircular') return renderCircular(info, refreshAfter);
  if (family === 'accessoryRectangular') return renderRectangular(info, refreshAfter);
  if (family === 'systemSmall') return renderSmall(info, refreshAfter);
  if (family === 'systemLarge' || family === 'systemExtraLarge') return renderLarge(info, refreshAfter);
  return renderMedium(info, refreshAfter);
}

function clean(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s || s === '按规则' || s === '无' || s.toLowerCase() === 'none') return null;
  return s;
}

// ---------- 数据 ----------

async function fetchInfo(ctx, policy, light) {
  const opts = { timeout: 8000 };
  if (policy) opts.policy = policy;

  const ipApiUrl =
    'http://ip-api.com/json/?lang=zh-CN&fields=status,message,country,countryCode,regionName,city,isp,org,as,query,proxy,hosting,mobile';

  const [base, v6] = await Promise.all([
    getJson(ctx, ipApiUrl, opts),
    light ? Promise.resolve(null)
          : getJson(ctx, 'https://api6.ipify.org?format=json', opts).catch(() => null),
  ]);

  if (!base || base.status !== 'success' || !base.query) {
    throw new Error('出口查询失败' + (base && base.message ? '：' + base.message : ''));
  }

  let risk = null;
  try {
    const q = await getJson(ctx, 'https://api.ipquery.io/' + encodeURIComponent(base.query), { timeout: 8000 });
    if (q && q.risk) risk = q.risk;
  } catch (_) { /* 拿不到就只显示基础信息 */ }

  return {
    ip: base.query,
    ipv6: v6 && v6.ip && v6.ip.includes(':') ? v6.ip : null,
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

async function getJson(ctx, url, opts) {
  const resp = await ctx.http.get(url, opts);
  return resp.json();
}

// ---------- 派生字段 ----------

function flagEmoji(cc) {
  if (!cc || cc.length !== 2) return '🌐';
  return String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
}

function place(info) {
  const parts = [info.country, info.region, info.city].filter(Boolean);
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
  if (score === null) return { score: null, label: '风险未知', color: '#98989F' };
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

// ---------- 样式（Egern / iOS 原生设计语言） ----------
// 分组背景 + 白色/深灰卡片、系统蓝强调、SF 语义字号、
// 设置式列表行（彩色图标块 + 标签 + 右侧次要值）、发丝分隔线。
// 颜色全部用 {light, dark} 自适应，跟随系统深浅色。

const C = {
  bg: { light: '#F2F2F7', dark: '#000000' },            // systemGroupedBackground
  card: { light: '#FFFFFF', dark: '#1C1C1E' },          // secondarySystemGroupedBackground
  label: { light: '#000000', dark: '#FFFFFF' },
  secondary: { light: '#3C3C4399', dark: '#EBEBF599' }, // secondaryLabel
  tertiary: { light: '#3C3C434D', dark: '#EBEBF54D' },  // tertiaryLabel
  separator: { light: '#3C3C432E', dark: '#54545899' },
  blue: { light: '#007AFF', dark: '#0A84FF' },
  green: { light: '#34C759', dark: '#30D158' },
  orange: { light: '#FF9500', dark: '#FF9F0A' },
  red: { light: '#FF3B30', dark: '#FF453A' },
  teal: { light: '#30B0C7', dark: '#40CBE0' },
  indigo: { light: '#5856D6', dark: '#5E5CE6' },
  gray: { light: '#8E8E93', dark: '#98989F' },
};

function riskColor(info) {
  const risk = riskView(info);
  if (risk.score === null) return C.gray;
  if (risk.score < 25) return C.green;
  if (risk.score < 50) return C.teal;
  if (risk.score < 75) return C.orange;
  return C.red;
}

const t = (text, size, weight, color, extra) => ({
  type: 'text',
  text: String(text),
  font: { size, weight: weight || 'regular' },
  textColor: color || C.label,
  maxLines: 1,
  minScale: 0.6,
  ...(extra || {}),
});

const row = (children, gap) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  gap: gap == null ? 8 : gap,
  children,
});

// 设置式彩色图标块
const iconTile = (symbol, bg, size) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  width: size || 28,
  height: size || 28,
  borderRadius: 7,
  backgroundColor: bg,
  children: [{
    type: 'image',
    src: 'sf-symbol:' + symbol,
    width: (size || 28) * 0.58,
    height: (size || 28) * 0.58,
    color: '#FFFFFF',
  }],
});

const separator = (inset) => ({
  type: 'stack',
  direction: 'row',
  padding: [0, 0, 0, inset || 0],
  children: [{
    type: 'stack',
    flex: 1,
    height: 0.5,
    backgroundColor: C.separator,
    children: [],
  }],
});

const root = (children, refreshAfter, padding) => ({
  type: 'widget',
  children,
  gap: 10,
  padding: padding == null ? 16 : padding,
  backgroundColor: C.bg,
  refreshAfter,
});

// 分组卡片：内部行与行之间自动加分隔线
function card(rows, inset) {
  const children = [];
  rows.forEach((r, i) => {
    if (i > 0) children.push(separator(inset == null ? 42 : inset));
    children.push(r);
  });
  return {
    type: 'stack',
    direction: 'column',
    alignItems: 'start',
    gap: 0,
    padding: [4, 12],
    borderRadius: 16,
    backgroundColor: C.card,
    children,
  };
}

// 设置式列表行：图标块 + 标签 ... 值
const listRow = (symbol, bg, label, value, valueColor) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  gap: 10,
  padding: [5, 0],
  children: [
    iconTile(symbol, bg, 26),
    t(label, 'subheadline', 'regular'),
    { type: 'spacer' },
    t(value, 'subheadline', 'regular', valueColor || C.secondary, { flex: 0 }),
  ],
});

function header(info) {
  return row([
    iconTile('globe.asia.australia.fill', C.blue, 26),
    t('出口 IP', 'headline', 'semibold'),
    { type: 'spacer' },
    t(info.policy || '按规则', 'subheadline', 'regular', C.blue),
    { type: 'image', src: 'sf-symbol:chevron.right', width: 11, height: 11, color: C.tertiary },
  ], 8);
}

function riskBar(info) {
  const risk = riskView(info);
  const frac = risk.score === null ? 0 : Math.max(2, Math.min(100, risk.score));
  return {
    type: 'stack',
    direction: 'row',
    gap: 0,
    height: 5,
    borderRadius: 999,
    backgroundColor: C.separator,
    children: [
      { type: 'stack', flex: frac, height: 5, borderRadius: 999, backgroundColor: riskColor(info), children: [] },
      { type: 'stack', flex: 100 - frac, height: 5, children: [] },
    ],
  };
}

function secondCard(second) {
  if (!second) return null;
  const risk = second.error ? null : riskView(second);
  return card([
    row([
      iconTile('arrow.triangle.branch', C.indigo, 28),
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 1,
        flex: 1,
        children: [
          t(second.policy, 'subheadline', 'semibold'),
          t(second.error ? '查询失败，检查组名或节点'
            : flagEmoji(second.countryCode) + ' ' + place(second),
            'caption1', 'regular', C.secondary),
        ],
      },
      second.error ? t('—', 'subheadline', 'regular', C.orange)
        : {
            type: 'stack',
            direction: 'column',
            alignItems: 'end',
            gap: 1,
            children: [
              t(second.ip, 'subheadline', 'semibold'),
              t(risk.label + (risk.score === null ? '' : ' ' + risk.score),
                'caption1', 'medium', riskColor(second)),
            ],
          },
    ], 10),
  ], 0);
}

// ---------- 各尺寸 ----------

function renderSmall(info, refreshAfter) {
  const risk = riskView(info);
  return root([
    header(info),
    {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: 2,
      children: [
        t(info.ip, 21, 'bold'),
        t(flagEmoji(info.countryCode) + ' ' + place(info), 'footnote', 'regular', C.secondary),
      ],
    },
    { type: 'spacer' },
    card([
      row([
        { type: 'stack', width: 8, height: 8, borderRadius: 999, backgroundColor: riskColor(info), children: [] },
        t(ipType(info), 'footnote', 'medium'),
        { type: 'spacer' },
        t(risk.label + (risk.score === null ? '' : ' ' + risk.score), 'footnote', 'semibold', riskColor(info)),
      ], 6),
    ], 0),
  ], refreshAfter, 14);
}

function renderMedium(info, refreshAfter) {
  const risk = riskView(info);
  const children = [
    header(info),
    row([
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 2,
        flex: 1,
        children: [
          t(info.ip, 24, 'bold'),
          t(flagEmoji(info.countryCode) + ' ' + place(info) + ' · ' + ipType(info),
            'footnote', 'regular', C.secondary),
        ],
      },
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'end',
        gap: 0,
        children: [
          t(risk.score === null ? '--' : String(risk.score), 24, 'bold', riskColor(info)),
          t('风险分 · ' + risk.label, 'caption1', 'regular', C.secondary),
        ],
      },
    ], 12),
    riskBar(info),
  ];
  const second = secondCard(info.second);
  if (second) {
    children.push(second);
  } else {
    children.push(row([
      t(info.isp || '未知运营商', 'footnote', 'regular', C.secondary),
      { type: 'spacer' },
      t((info.ipv6 ? 'IPv6 ✓ · ' : '无 IPv6 · ') + info.time, 'caption1', 'regular', C.tertiary),
    ]));
  }
  return root(children, refreshAfter, 14);
}

function renderLarge(info, refreshAfter) {
  const risk = riskView(info);
  const ispLine = info.org && info.org !== info.isp
    ? (info.isp || '未知') + ' · ' + info.org
    : (info.isp || info.org || '未知');
  const typeLine = flagsLine(info) === '无标记' ? ipType(info)
    : ipType(info) + ' · ' + flagsLine(info);
  const children = [
    header(info),
    {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: 5,
      children: [
        t(info.ip, 27, 'bold'),
        row([
          t(flagEmoji(info.countryCode) + ' ' + place(info), 'subheadline', 'regular', C.secondary),
          { type: 'spacer' },
          t(risk.label + (risk.score === null ? '' : ' ' + risk.score),
            'subheadline', 'semibold', riskColor(info)),
        ]),
        riskBar(info),
      ],
    },
    card([
      listRow('shield.lefthalf.filled', C.green, 'IP 类型', typeLine),
      listRow('antenna.radiowaves.left.and.right', C.blue, '运营商', ispLine),
      listRow('number', C.orange, 'ASN', info.asn ? info.asn.split(' ')[0] : '未知'),
      listRow('network', C.teal, 'IPv6', info.ipv6 || '无'),
    ]),
  ];
  const second = secondCard(info.second);
  if (second) {
    children.push(second);
  } else {
    children.push(row([
      t('ip-api · ipquery', 'caption1', 'regular', C.tertiary),
      { type: 'spacer' },
      t('更新 ' + info.time, 'caption1', 'regular', C.tertiary),
    ]));
  }
  const out = root(children, refreshAfter, 14);
  out.gap = 8;
  return out;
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
        t(flagEmoji(info.countryCode) + ' ' + (info.country || ''), 'subheadline', 'semibold'),
        { type: 'spacer' },
        t((info.policy || '按规则') + ' · ' + risk.label, 'caption1', 'semibold', riskColor(info)),
      ]),
      t(info.ip, 'headline', 'bold'),
      t(ipType(info) + ' · ' + (info.city || info.isp || ''), 'caption1', 'regular', C.secondary),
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
      t(flagEmoji(info.countryCode), 15, 'regular', C.label, { textAlign: 'center' }),
      t(risk.score === null ? '--' : String(risk.score), 20, 'bold', riskColor(info), { textAlign: 'center' }),
      t('风险分', 9, 'regular', C.secondary, { textAlign: 'center' }),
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
        (info.policy ? ' · ' + info.policy : '') +
        (risk.score === null ? '' : ' · 风险 ' + risk.score),
        'subheadline', 'medium'),
    ],
  };
}

function renderError(policy, msg, refreshAfter) {
  return root([
    header({ policy }),
    card([
      row([
        iconTile('wifi.exclamationmark', C.orange, 28),
        {
          type: 'stack',
          direction: 'column',
          alignItems: 'start',
          gap: 2,
          flex: 1,
          children: [
            t('出口查询失败', 'subheadline', 'semibold'),
            t(policy
              ? '策略组「' + policy + '」请求失败，检查组名或该组节点是否可用。'
              : '检查代理连接后点小组件刷新。', 'caption1', 'regular', C.secondary, { maxLines: 3 }),
          ],
        },
      ], 10),
    ], 0),
    t(msg, 'caption2', 'regular', C.tertiary, { maxLines: 2 }),
  ], refreshAfter);
}
