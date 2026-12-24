/**
 * 出口 IP 检测 - Egern 原生小组件 v2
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

// ---------- 样式 ----------

const C = {
  text: '#FFFFFF',
  sub: '#FFFFFFB3',
  faint: '#FFFFFF73',
  chipBg: '#FFFFFF1F',
  cardBg: '#FFFFFF14',
  accent: '#64D2FF',
};

const GRADIENT = {
  type: 'linear',
  colors: ['#0B1E3A', '#0E3A5D', '#0B5563'],
  stops: [0, 0.55, 1],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 1, y: 1 },
};

const t = (text, size, weight, color, extra) => ({
  type: 'text',
  text: String(text),
  font: { size, weight: weight || 'regular' },
  textColor: color || C.text,
  maxLines: 1,
  minScale: 0.55,
  ...(extra || {}),
});

const mono = (text, size, weight, color) =>
  t(text, size, weight, color, { font: { size, weight: weight || 'regular', family: 'Menlo' } });

const row = (children, gap) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  gap: gap == null ? 6 : gap,
  children,
});

const chip = (text, color) => ({
  type: 'stack',
  direction: 'row',
  alignItems: 'center',
  padding: [3, 8],
  borderRadius: 999,
  backgroundColor: color ? color + '33' : C.chipBg,
  children: [t(text, 11, 'semibold', color || C.text)],
});

const root = (children, refreshAfter, padding) => ({
  type: 'widget',
  children,
  gap: 7,
  padding: padding == null ? 14 : padding,
  backgroundGradient: GRADIENT,
  refreshAfter,
});

function riskRing(info, size) {
  const risk = riskView(info);
  const r = 26;
  const circ = 2 * Math.PI * r;
  const frac = risk.score === null ? 0 : Math.min(1, risk.score / 100);
  const dash = (circ * frac).toFixed(1) + ' ' + circ.toFixed(1);
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>" +
    "<circle cx='32' cy='32' r='" + r + "' fill='none' stroke='rgba(255,255,255,0.18)' stroke-width='6'/>" +
    "<circle cx='32' cy='32' r='" + r + "' fill='none' stroke='" + risk.color + "' stroke-width='6' " +
    "stroke-linecap='round' stroke-dasharray='" + dash + "' transform='rotate(-90 32 32)'/>" +
    "<text x='32' y='31' text-anchor='middle' font-size='17' font-weight='700' fill='#FFFFFF' font-family='-apple-system'>" +
    (risk.score === null ? '--' : risk.score) + '</text>' +
    "<text x='32' y='45' text-anchor='middle' font-size='9' fill='rgba(255,255,255,0.65)' font-family='-apple-system'>" +
    risk.label + '</text></svg>';
  return {
    type: 'image',
    src: 'data:image/svg+xml,' + svg,
    width: size,
    height: size,
    resizable: false,
  };
}

function header(info) {
  return row([
    { type: 'image', src: 'sf-symbol:globe.asia.australia.fill', width: 14, height: 14, color: C.accent },
    t('出口 IP', 12, 'semibold', C.sub),
    { type: 'spacer' },
    chip(info.policy || '按规则'),
  ]);
}

function secondLine(second) {
  if (!second) return null;
  const right = second.error
    ? t('查询失败', 12, 'medium', '#FF9F0A')
    : row([
        t(flagEmoji(second.countryCode) + ' ' + (second.city || second.country || ''), 12, 'regular', C.sub),
        mono(second.ip, 12, 'semibold'),
        chip(riskView(second).label, riskView(second).color),
      ], 6);
  return {
    type: 'stack',
    direction: 'row',
    alignItems: 'center',
    gap: 6,
    padding: [7, 10],
    borderRadius: 12,
    backgroundColor: C.cardBg,
    children: [
      { type: 'image', src: 'sf-symbol:arrow.triangle.branch', width: 12, height: 12, color: C.faint },
      t(second.policy, 12, 'semibold', C.sub),
      { type: 'spacer' },
      right,
    ],
  };
}

// ---------- 各尺寸 ----------

function renderSmall(info, refreshAfter) {
  const risk = riskView(info);
  return root([
    header(info),
    row([
      t(flagEmoji(info.countryCode), 20),
      t(info.country || '未知', 15, 'bold'),
      { type: 'spacer' },
      chip(risk.label, risk.color),
    ]),
    mono(info.ip, 16, 'bold'),
    t([info.region, info.city].filter(Boolean).join(' ') || info.isp, 12, 'regular', C.sub),
    { type: 'spacer' },
    row([
      t(ipType(info), 11, 'medium', C.accent),
      { type: 'spacer' },
      t(info.time, 11, 'regular', C.faint),
    ]),
  ], refreshAfter);
}

function renderMedium(info, refreshAfter) {
  const children = [
    header(info),
    row([
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 4,
        flex: 1,
        children: [
          row([
            t(flagEmoji(info.countryCode), 17),
            t(place(info), 14, 'semibold'),
          ]),
          mono(info.ip, 23, 'bold'),
          row([
            chip(ipType(info), C.accent),
            info.asn ? chip(info.asn.split(' ')[0]) : chip('ASN 未知'),
          ], 6),
        ],
      },
      riskRing(info, 72),
    ], 10),
    row([
      t(info.isp || '未知运营商', 12, 'regular', C.sub),
      { type: 'spacer' },
      t(info.ipv6 ? 'IPv6 ✓' : '无 IPv6', 11, 'regular', C.faint),
      t('· ' + info.time, 11, 'regular', C.faint),
    ]),
  ];
  const second = secondLine(info.second);
  if (second) children.push(second);
  return root(children, refreshAfter);
}

function renderLarge(info, refreshAfter) {
  const line = (k, v) => row([
    t(k, 13, 'regular', C.sub),
    { type: 'spacer' },
    t(v, 13, 'medium'),
  ]);
  const children = [
    header(info),
    row([
      {
        type: 'stack',
        direction: 'column',
        alignItems: 'start',
        gap: 5,
        flex: 1,
        children: [
          row([
            t(flagEmoji(info.countryCode), 19),
            t(place(info), 16, 'bold'),
          ]),
          mono(info.ip, 27, 'bold'),
          row([
            chip(ipType(info), C.accent),
            chip(flagsLine(info)),
          ], 6),
        ],
      },
      riskRing(info, 84),
    ], 10),
    {
      type: 'stack',
      direction: 'column',
      alignItems: 'start',
      gap: 8,
      padding: [12, 12],
      borderRadius: 16,
      backgroundColor: C.cardBg,
      children: [
        line('运营商', info.isp || '未知'),
        line('组织', info.org || '未知'),
        line('ASN', info.asn || '未知'),
        line('IPv6', info.ipv6 || '无'),
      ],
    },
  ];
  const second = secondLine(info.second);
  if (second) children.push(second);
  children.push(row([
    t('ip-api · ipquery', 11, 'regular', C.faint),
    { type: 'spacer' },
    t('更新 ' + info.time, 11, 'regular', C.faint),
  ]));
  return root(children, refreshAfter, 16);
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
        t(flagEmoji(info.countryCode) + ' ' + (info.country || ''), 13, 'semibold', { light: '#111318', dark: '#FFFFFF' }),
        { type: 'spacer' },
        t((info.policy || '按规则') + ' · ' + risk.label, 11, 'semibold', risk.color),
      ]),
      mono(info.ip, 15, 'bold', { light: '#111318', dark: '#FFFFFF' }),
      t(ipType(info) + ' · ' + (info.city || info.isp || ''), 11, 'regular', { light: '#6B7280', dark: '#9AA5B5' }),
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
      t(flagEmoji(info.countryCode), 15, 'regular', { light: '#111318', dark: '#FFFFFF' }, { textAlign: 'center' }),
      t(risk.score === null ? '--' : String(risk.score), 20, 'bold', risk.color, { textAlign: 'center' }),
      t('风险分', 9, 'regular', { light: '#6B7280', dark: '#9AA5B5' }, { textAlign: 'center' }),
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
        13, 'medium', { light: '#111318', dark: '#FFFFFF' }),
    ],
  };
}

function renderError(policy, msg, refreshAfter) {
  return root([
    header({ policy }),
    row([
      { type: 'image', src: 'sf-symbol:wifi.exclamationmark', width: 18, height: 18, color: '#FF9F0A' },
      t('出口查询失败', 16, 'bold'),
    ]),
    t(policy
      ? '策略组「' + policy + '」请求失败：检查组名是否与配置完全一致，或该组当前节点是否可用。'
      : '检查代理连接后点小组件刷新。', 12, 'regular', C.sub, { maxLines: 3 }),
    t(msg, 11, 'regular', C.faint, { maxLines: 2 }),
  ], refreshAfter);
}
