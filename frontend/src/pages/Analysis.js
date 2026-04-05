import React, { useState, useEffect, useCallback, useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
import { API_BASE } from '../config';
import { modelAPI } from '../services/api';
import './Analysis.css';

const MOCK_HOURLY = Array.from({ length: 24 }, (_, i) => ({ hour: i, count: Math.floor(Math.sin(i / 4) * 10 + 15 + Math.random() * 8) }));
const MOCK_DAILY = [
  { day: '周一', count: 42 }, { day: '周二', count: 58 }, { day: '周三', count: 71 },
  { day: '周四', count: 65 }, { day: '周五', count: 83 }, { day: '周六', count: 29 }, { day: '周日', count: 18 },
];
const MOCK_SOURCES = [
  { ip: '192.168.12.45', count: 34, main_attack_type: 'SQL注入' },
  { ip: '10.0.0.78', count: 27, main_attack_type: 'XSS攻击' },
  { ip: '172.16.8.23', count: 19, main_attack_type: 'SQL注入' },
  { ip: '192.168.5.101', count: 15, main_attack_type: '扫描攻击' },
  { ip: '10.10.1.200', count: 9, main_attack_type: 'XSS攻击' },
  { ip: '192.168.99.3', count: 7, main_attack_type: '扫描攻击' },
  { ip: '172.31.0.5', count: 5, main_attack_type: 'SQL注入' },
];
const MOCK_URLS = [
  { url: '/admin/login.php', count: 42, attacks: 38, main_type: 'SQL注入' },
  { url: '/api/users?id=1', count: 35, attacks: 31, main_type: 'SQL注入' },
  { url: '/search?q=<script>', count: 28, attacks: 26, main_type: 'XSS攻击' },
  { url: '/wp-admin/', count: 24, attacks: 22, main_type: '扫描攻击' },
  { url: '/phpmyadmin/', count: 19, attacks: 19, main_type: '扫描攻击' },
  { url: '/api/config', count: 16, attacks: 14, main_type: 'SQL注入' },
  { url: '/comment/post', count: 13, attacks: 11, main_type: 'XSS攻击' },
];
const MOCK_STATUS = [
  { code: 200, count: 580, label: '正常响应' },
  { code: 403, count: 145, label: '禁止访问' },
  { code: 404, count: 98, label: '未找到' },
  { code: 500, count: 42, label: '服务器错误' },
  { code: 302, count: 35, label: '重定向' },
  { code: 401, count: 28, label: '未授权' },
];
const MOCK_TYPES = [
  { type: '正常请求', count: 713, pct: 71.3, trend: 'stable' },
  { type: 'SQL注入', count: 98, pct: 9.8, trend: 'up' },
  { type: 'XSS攻击', count: 112, pct: 11.2, trend: 'up' },
  { type: '扫描攻击', count: 77, pct: 7.7, trend: 'down' },
];

const typeColorMap = { 'SQL注入': '#ef4444', 'XSS攻击': '#f59e0b', '扫描攻击': '#3b82f6', '正常请求': '#10b981' };
const riskColors = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabels = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const statusColors = { 200: '#10b981', 302: '#6366f1', 401: '#f59e0b', 403: '#f97316', 404: '#94a3b8', 500: '#ef4444' };

const TABS = [
  { key: 'time', label: '时间维度' },
  { key: 'source', label: 'IP 维度' },
  { key: 'url', label: 'URL 维度' },
  { key: 'status', label: '状态码' },
  { key: 'type', label: '攻击类型' },
  { key: 'profile', label: 'IP 画像' },
];

const Analysis = () => {
  const [activeTab, setActiveTab] = useState('time');
  const [timeRange, setTimeRange] = useState('24H');
  const [hourly, setHourly] = useState(MOCK_HOURLY);
  const [daily, setDaily] = useState(MOCK_DAILY);
  const [sources, setSources] = useState(MOCK_SOURCES);
  const [urls] = useState(MOCK_URLS);
  const [statusCodes] = useState(MOCK_STATUS);
  const [attackTypes] = useState(MOCK_TYPES);
  const [loading, setLoading] = useState(false);
  const [filterType, setFilterType] = useState(null);

  const [profileIP, setProfileIP] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const dataRes = await axios.post(`${API_BASE}/data/generate`, { n_samples: 200 }, { timeout: 8000 });
      const logs = dataRes.data?.data?.sample || [];
      const attacks = logs.map(l => ({ ip: l.ip, url: l.url, timestamp: l.timestamp, attack_type: l.label }));
      if (attacks.length) {
        const [patternRes, sourceRes] = await Promise.all([
          axios.post(`${API_BASE}/analysis/time-pattern`, { attacks }, { timeout: 8000 }),
          axios.post(`${API_BASE}/analysis/attack-source`, { attacks }, { timeout: 8000 }),
        ]);
        if (patternRes.data?.data?.hourly?.length) setHourly(patternRes.data.data.hourly);
        if (patternRes.data?.data?.daily?.length) setDaily(patternRes.data.data.daily);
        if (sourceRes.data?.data?.length) setSources(sourceRes.data.data);
      }
    } catch { /* mock */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleProfileSearch = async () => {
    if (!profileIP.trim()) return;
    setProfileLoading(true);
    try {
      const res = await modelAPI.ipProfile(profileIP.trim());
      if (res?.data) setProfile(res.data);
    } catch { setProfile(null); }
    setProfileLoading(false);
  };

  const handleIPClick = (ip) => {
    setProfileIP(ip);
    setActiveTab('profile');
    setTimeout(async () => {
      setProfileLoading(true);
      try {
        const res = await modelAPI.ipProfile(ip);
        if (res?.data) setProfile(res.data);
      } catch { setProfile(null); }
      setProfileLoading(false);
    }, 100);
  };

  const filteredSources = useMemo(() => {
    if (!filterType) return sources;
    return sources.filter(s => s.main_attack_type === filterType);
  }, [sources, filterType]);

  const filteredUrls = useMemo(() => {
    if (!filterType) return urls;
    return urls.filter(u => u.main_type === filterType);
  }, [urls, filterType]);

  const hourlyOption = {
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 40, right: 20, top: 16, bottom: 30 },
    xAxis: { type: 'category', data: hourly.map(h => `${String(h.hour).padStart(2, '0')}:00`), axisLabel: { color: '#64748b', fontSize: 10, rotate: 45 }, axisLine: { lineStyle: { color: '#d1d5db' } }, axisTick: { show: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    series: [{ type: 'bar', barMaxWidth: 20, data: hourly.map(h => h.count), itemStyle: { color: '#2563eb', borderRadius: [3, 3, 0, 0] } }],
  };

  const dailyOption = {
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 40, right: 20, top: 16, bottom: 30 },
    xAxis: { type: 'category', data: daily.map(d => d.day), axisLabel: { color: '#64748b', fontSize: 12 }, axisLine: { lineStyle: { color: '#d1d5db' } }, axisTick: { show: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    series: [{ type: 'line', smooth: true, data: daily.map(d => d.count), lineStyle: { color: '#10b981', width: 2.5 }, itemStyle: { color: '#10b981' }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(16,185,129,0.15)' }, { offset: 1, color: 'rgba(16,185,129,0)' }] } }, symbol: 'circle', symbolSize: 6 }],
  };

  const sourceOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 110, right: 20, top: 10, bottom: 30 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'category', data: filteredSources.slice(0, 7).map(s => s.ip), axisLabel: { color: '#1e293b', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{ type: 'bar', barMaxWidth: 18, data: filteredSources.slice(0, 7).map(s => s.count), itemStyle: { color: '#f59e0b', borderRadius: [0, 4, 4, 0] } }],
  };

  const urlBarOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 180, right: 20, top: 10, bottom: 30 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'category', data: filteredUrls.slice(0, 7).map(u => u.url.length > 25 ? u.url.slice(0, 25) + '...' : u.url), axisLabel: { color: '#1e293b', fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [
      { name: '总请求', type: 'bar', barMaxWidth: 14, data: filteredUrls.slice(0, 7).map(u => u.count), itemStyle: { color: '#94a3b8', borderRadius: [0, 4, 4, 0] }, barGap: '10%' },
      { name: '攻击数', type: 'bar', barMaxWidth: 14, data: filteredUrls.slice(0, 7).map(u => u.attacks), itemStyle: { color: '#ef4444', borderRadius: [0, 4, 4, 0] } },
    ],
  };

  const statusPieOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    series: [{
      type: 'pie', radius: ['35%', '60%'],
      data: statusCodes.map(s => ({ name: `${s.code} ${s.label}`, value: s.count })),
      color: statusCodes.map(s => statusColors[s.code] || '#94a3b8'),
      itemStyle: { borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
      label: { show: true, position: 'outside', formatter: '{b}\n{d}%', fontSize: 11, color: '#334155', lineHeight: 16 },
      labelLine: { show: true, length: 10, length2: 6, lineStyle: { color: '#94a3b8' } },
    }],
  };

  const typeRadarOption = {
    tooltip: { backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    radar: {
      indicator: attackTypes.filter(t => t.type !== '正常请求').map(t => ({ name: t.type, max: Math.max(...attackTypes.map(a => a.count)) * 1.2 })),
      shape: 'polygon',
      splitArea: { areaStyle: { color: ['rgba(37,99,235,0.02)', 'rgba(37,99,235,0.04)'] } },
      axisName: { color: '#64748b', fontSize: 12 },
      splitLine: { lineStyle: { color: '#e5e7eb' } },
      axisLine: { lineStyle: { color: '#e5e7eb' } },
    },
    series: [{
      type: 'radar',
      data: [{ value: attackTypes.filter(t => t.type !== '正常请求').map(t => t.count), name: '攻击分布', areaStyle: { color: 'rgba(37,99,235,0.12)' }, lineStyle: { color: '#2563eb', width: 2 }, itemStyle: { color: '#2563eb' } }],
    }],
  };

  const profileHourOption = profile ? {
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 40, right: 20, top: 16, bottom: 30 },
    xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`), axisLabel: { color: '#64748b', fontSize: 10, rotate: 45 }, axisLine: { lineStyle: { color: '#d1d5db' } }, axisTick: { show: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    series: [{ type: 'bar', barMaxWidth: 18, data: profile.hour_distribution || [], itemStyle: { color: '#6366f1', borderRadius: [3, 3, 0, 0] } }],
  } : {};

  const profileTypeOption = profile ? {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    series: [{
      type: 'pie', radius: ['40%', '65%'],
      data: Object.entries(profile.type_distribution || {}).map(([k, v]) => ({ name: k, value: v })),
      color: ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'],
      itemStyle: { borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
      label: { show: true, position: 'outside', formatter: '{b}\n{d}%', fontSize: 12, color: '#334155', lineHeight: 18 },
      labelLine: { show: true, length: 12, length2: 8, lineStyle: { color: '#94a3b8' } },
    }],
  } : {};

  return (
    <div className="analysis-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">多维攻击分析</h1>
          <p className="dash-sub">多维度关联分析 · IP/URL 画像 · 攻击行为建模</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {['24H', '7D', '30D'].map(r => (
            <button key={r} className={`range-btn ${timeRange === r ? 'active' : ''}`} onClick={() => setTimeRange(r)}>
              {r === '24H' ? '24小时' : r === '7D' ? '7天' : '30天'}
            </button>
          ))}
          <button className="btn-outline" onClick={fetchData} disabled={loading}>{loading ? '加载中...' : '↻ 刷新'}</button>
        </div>
      </div>

      {/* Global filter */}
      {filterType && (
        <div className="global-filter">
          <span className="gf-label">当前筛选：</span>
          <span className="gf-tag" style={{ background: (typeColorMap[filterType] || '#64748b') + '15', color: typeColorMap[filterType] || '#64748b' }}>
            {filterType}
          </span>
          <button className="gf-clear" onClick={() => setFilterType(null)}>清除筛选</button>
        </div>
      )}

      {/* Dimension tabs */}
      <div className="dim-tabs">
        {TABS.map(tab => (
          <span key={tab.key} className={`dim-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}>{tab.label}</span>
        ))}
      </div>

      {/* ===== 时间维度 ===== */}
      {activeTab === 'time' && (
        <>
          <div className="analysis-grid-2">
            <div className="chart-box">
              <div className="chart-box-title">小时攻击分布</div>
              <ReactECharts option={hourlyOption} style={{ height: 260 }} />
            </div>
            <div className="chart-box">
              <div className="chart-box-title">每周攻击趋势</div>
              <ReactECharts option={dailyOption} style={{ height: 260 }} />
            </div>
          </div>
          <div className="chart-box">
            <div className="chart-box-title">时间模式洞察</div>
            <div className="insight-cards">
              {(() => {
                const maxH = hourly.reduce((a, b) => b.count > a.count ? b : a, hourly[0]);
                const minH = hourly.reduce((a, b) => b.count < a.count ? b : a, hourly[0]);
                const maxD = daily.reduce((a, b) => b.count > a.count ? b : a, daily[0]);
                return (
                  <>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>!</div>
                      <div>
                        <div className="ic-title">攻击高峰时段</div>
                        <div className="ic-desc">{String(maxH.hour).padStart(2, '0')}:00 — {maxH.count} 次攻击</div>
                      </div>
                    </div>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981' }}>✓</div>
                      <div>
                        <div className="ic-title">攻击低谷时段</div>
                        <div className="ic-desc">{String(minH.hour).padStart(2, '0')}:00 — {minH.count} 次攻击</div>
                      </div>
                    </div>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b' }}>↑</div>
                      <div>
                        <div className="ic-title">每周高峰日</div>
                        <div className="ic-desc">{maxD.day} — {maxD.count} 次攻击</div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </>
      )}

      {/* ===== IP 维度 ===== */}
      {activeTab === 'source' && (
        <div className="analysis-grid-2">
          <div className="chart-box">
            <div className="chart-box-title">攻击来源 TOP 7 {filterType && <span className="chart-hint">{filterType}</span>}</div>
            <ReactECharts option={sourceOption} style={{ height: 280 }} />
          </div>
          <div className="chart-box">
            <div className="chart-box-title">攻击来源详情 <span className="chart-hint">点击 IP 查看画像</span></div>
            <div className="source-list">
              {filteredSources.slice(0, 7).map((s, i) => (
                <div key={i} className="source-row clickable" onClick={() => handleIPClick(s.ip)}>
                  <span className="source-rank">{i + 1}</span>
                  <code className="source-ip">{s.ip}</code>
                  <span className="source-count">{s.count} 次</span>
                  <span className="source-type" style={{ background: typeColorMap[s.main_attack_type] + '18', color: typeColorMap[s.main_attack_type] }}>
                    {s.main_attack_type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===== URL 维度 ===== */}
      {activeTab === 'url' && (
        <>
          <div className="analysis-grid-2">
            <div className="chart-box">
              <div className="chart-box-title">高危 URL TOP 7 {filterType && <span className="chart-hint">{filterType}</span>}</div>
              <ReactECharts option={urlBarOption} style={{ height: 300 }} />
            </div>
            <div className="chart-box">
              <div className="chart-box-title">URL 攻击详情 <span className="chart-hint">点击类型筛选全局</span></div>
              <div className="source-list">
                {filteredUrls.slice(0, 7).map((u, i) => (
                  <div key={i} className="source-row">
                    <span className="source-rank">{i + 1}</span>
                    <code className="source-ip" style={{ fontSize: 12 }}>{u.url.length > 30 ? u.url.slice(0, 30) + '...' : u.url}</code>
                    <span className="source-count">{u.attacks}/{u.count}</span>
                    <span className="source-type clickable" onClick={() => setFilterType(u.main_type === filterType ? null : u.main_type)}
                      style={{ background: typeColorMap[u.main_type] + '18', color: typeColorMap[u.main_type] }}>
                      {u.main_type}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="chart-box">
            <div className="chart-box-title">URL 风险洞察</div>
            <div className="insight-cards">
              {(() => {
                const maxUrl = filteredUrls.reduce((a, b) => b.attacks > a.attacks ? b : a, filteredUrls[0]);
                const avgRate = filteredUrls.length ? (filteredUrls.reduce((s, u) => s + u.attacks / u.count, 0) / filteredUrls.length * 100).toFixed(1) : 0;
                return (
                  <>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>!</div>
                      <div>
                        <div className="ic-title">最高危 URL</div>
                        <div className="ic-desc">{maxUrl?.url?.slice(0, 30)} — {maxUrl?.attacks} 次攻击</div>
                      </div>
                    </div>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b' }}>%</div>
                      <div>
                        <div className="ic-title">平均攻击率</div>
                        <div className="ic-desc">{avgRate}% 的请求为攻击行为</div>
                      </div>
                    </div>
                    <div className="insight-card">
                      <div className="ic-icon" style={{ background: 'rgba(59,130,246,0.1)', color: '#3b82f6' }}>#</div>
                      <div>
                        <div className="ic-title">受攻击 URL 数</div>
                        <div className="ic-desc">{filteredUrls.length} 个 URL 存在攻击行为</div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </>
      )}

      {/* ===== 状态码维度 ===== */}
      {activeTab === 'status' && (
        <div className="analysis-grid-2">
          <div className="chart-box">
            <div className="chart-box-title">HTTP 状态码分布</div>
            <ReactECharts option={statusPieOption} style={{ height: 300 }} />
          </div>
          <div className="chart-box">
            <div className="chart-box-title">状态码详情</div>
            <div className="status-list">
              {statusCodes.map((s, i) => (
                <div key={i} className="status-row">
                  <span className="status-code" style={{ color: statusColors[s.code] || '#64748b' }}>{s.code}</span>
                  <span className="status-label">{s.label}</span>
                  <div className="status-bar-bg">
                    <div className="status-bar-fill" style={{
                      width: `${(s.count / Math.max(...statusCodes.map(x => x.count))) * 100}%`,
                      background: statusColors[s.code] || '#94a3b8'
                    }} />
                  </div>
                  <span className="status-count">{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===== 攻击类型维度 ===== */}
      {activeTab === 'type' && (
        <>
          <div className="analysis-grid-2">
            <div className="chart-box">
              <div className="chart-box-title">攻击类型雷达图</div>
              <ReactECharts option={typeRadarOption} style={{ height: 300 }} />
            </div>
            <div className="chart-box">
              <div className="chart-box-title">攻击类型统计 <span className="chart-hint">点击类型筛选全局</span></div>
              <div className="type-list">
                {attackTypes.map((t, i) => (
                  <div key={i} className={`type-row ${filterType === t.type ? 'selected' : ''}`}
                    onClick={() => setFilterType(t.type === filterType ? null : t.type)}>
                    <span className="type-dot" style={{ background: typeColorMap[t.type] || '#94a3b8' }} />
                    <span className="type-name">{t.type}</span>
                    <span className="type-count">{t.count}</span>
                    <span className="type-pct">{t.pct}%</span>
                    <span className={`type-trend ${t.trend}`}>
                      {t.trend === 'up' ? '↑ 上升' : t.trend === 'down' ? '↓ 下降' : '— 平稳'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ===== IP 画像 ===== */}
      {activeTab === 'profile' && (
        <div className="profile-section">
          <div className="profile-search">
            <input className="profile-input" placeholder="输入 IP 地址进行画像分析..."
              value={profileIP} onChange={e => setProfileIP(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleProfileSearch()} />
            <button className="btn-blue" onClick={handleProfileSearch} disabled={profileLoading}>
              {profileLoading ? '分析中...' : '生成画像'}
            </button>
          </div>

          {profile && (
            <>
              <div className="profile-header">
                <div className="ph-ip">
                  <div className="ph-avatar">IP</div>
                  <div>
                    <div className="ph-addr">{profile.ip}</div>
                    <div className="ph-meta">
                      {profile.is_scanner && <span className="ph-tag scanner">高频扫描源</span>}
                      <span className="ph-tag" style={{
                        background: (riskColors[profile.risk_level] || '#10b981') + '15',
                        color: riskColors[profile.risk_level] || '#10b981'
                      }}>{riskLabels[profile.risk_level] || '低危'}</span>
                    </div>
                  </div>
                </div>
                <div className="ph-stats">
                  <div className="ph-stat">
                    <div className="ph-stat-val">{profile.total_requests}</div>
                    <div className="ph-stat-label">请求总数</div>
                  </div>
                  <div className="ph-stat">
                    <div className="ph-stat-val" style={{ color: '#ef4444' }}>{profile.attack_count}</div>
                    <div className="ph-stat-label">攻击次数</div>
                  </div>
                  <div className="ph-stat">
                    <div className="ph-stat-val" style={{ color: '#f59e0b' }}>{profile.attack_rate}%</div>
                    <div className="ph-stat-label">攻击占比</div>
                  </div>
                  <div className="ph-stat">
                    <div className="ph-stat-val" style={{ color: riskColors[profile.risk_level] }}>{profile.risk_score}</div>
                    <div className="ph-stat-label">风险评分</div>
                  </div>
                </div>
              </div>

              <div className="analysis-grid-2">
                <div className="chart-box">
                  <div className="chart-box-title">攻击类型分布</div>
                  <ReactECharts option={profileTypeOption} style={{ height: 260 }} />
                </div>
                <div className="chart-box">
                  <div className="chart-box-title">活跃时段分布</div>
                  <ReactECharts option={profileHourOption} style={{ height: 260 }} />
                </div>
              </div>

              <div className="chart-box">
                <div className="chart-box-title">常访问 URL TOP 10</div>
                <div className="url-list">
                  {Object.entries(profile.top_urls || {}).slice(0, 10).map(([url, count], i) => (
                    <div key={i} className="url-row">
                      <span className="url-rank">{i + 1}</span>
                      <code className="url-path">{url}</code>
                      <span className="url-count">{count} 次</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {!profile && !profileLoading && (
            <div className="profile-empty">输入 IP 地址并点击"生成画像"，或从 IP 维度页面点击 IP 进入</div>
          )}
        </div>
      )}
    </div>
  );
};

export default Analysis;
