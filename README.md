# 出口 IP 检测 · Egern 原生小组件

在 iOS 主屏幕 / 锁定屏幕显示当前出口 IP 信息：IPv4、IPv6、位置、运营商、ASN、IP 类型（机房 / 住宅推测 / 移动 / VPN 等）与风险分。

## 一键导入

在 Egern 中打开下面的链接，或到「工具 → 模块」手动添加模块 URL：

```
https://egernapp.com/modules/new?name=出口IP检测&url=https://raw.githubusercontent.com/quiteQa/egern-ip-widget/main/ip-widget.yaml
```

模块 URL（手动添加时填这个）：

```
https://raw.githubusercontent.com/quiteQa/egern-ip-widget/main/ip-widget.yaml
```

导入后到「分析」页左上角小组件画廊确认「出口 IP」出现，再长按主屏幕空白处 → + → 搜索 Egern → 添加小组件 → 长按编辑，选择「出口 IP」。锁屏小组件同理。

## 数据源

均免费、无需 API Key：

- [ip-api.com](http://ip-api.com) — 出口 IPv4、中文位置、ISP、proxy/hosting/mobile 标记
- [api.ipquery.io](https://api.ipquery.io) — 风险分 risk_score、vpn/proxy/datacenter/tor 标记（分数偏宽松，仅供参考）
- [api6.ipify.org](https://api6.ipify.org) — 出口 IPv6，无 IPv6 出口时自动隐藏

## 指定要测试的策略组

导入模块后，在模块编辑页的 Env 里填：

- `POLICY` — 要测试的策略组或节点名，必须与配置里完全一致，如 `PROXY`、`VPS`、`CF`、`DIRECT`。留空则按当前规则走。
- `POLICY2` — 可选，第二个对比组；填了之后中/大尺寸底部会多一行它的出口摘要（位置、IP、纯净度），方便两个组同屏对比。
- `REFRESH_MINUTES` — 建议刷新间隔（分钟），默认 30，实际刷新由 iOS 调度。

小组件标题栏右侧的徽标会显示当前测的是哪个组；组名填错或该组节点不可用时，小组件会直接提示检查组名。

## 尺寸

主屏小 / 中 / 大，锁屏矩形 / 圆形 / 内联均有适配，深浅色自动切换。
