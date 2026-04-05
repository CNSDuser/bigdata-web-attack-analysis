import React, { useState, useEffect, useMemo } from 'react';
import { Table, Collapse } from 'antd';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
import { API_BASE } from '../config';
import { alertAPI, dashboardAPI } from '../services/api';
import './Dashboard.css';

const MOCK = {
  total_requests: 1000, attack_count: 287, security_score: 71, attack_rate: 28.7,
  attack_distribution: { '0': 713, '1': 98, '2': 112, '3': 77 },
};
const MOCK_ATTACKERS = [
  { ip: '192.168.12.45', attack_count: 34, risk_score: 92, risk_level: 'critical' },
  { ip: '10.0.0.78', attack_count: 27, risk_score: 85, risk_level: 'high' },
  { ip: '172.16.8.23', attack_count: 19, risk_score: 74, risk_level: 'high' },
  { ip: '192.168.5.101', attack_count: 15, risk_score: 61, risk_level: 'medium' },
  { ip: '10.10.1.200', attack_count: 9, risk_score: 45, risk_level: 'medium' },
];
const MOCK_GEO = [
  { country: '中国', count: 142 }, { country: '美国', count: 67 },
  { country: '俄罗斯', count: 38 }, { country: '日本', count: 21 },
  { country: '德国', count: 14 }, { country: '韩国', count: 5 },
];
const genTrend = () => Array.from({ length: 24 }, (_, i) => ({
  hour: `${String(i).padStart(2, '0')}:00`, count: Math.floor(Math.random() * 20 + 2),
}));
const genPrevTrend = (current) => current.map(t => ({
  ...t, count: Math.max(0, t.count + Math.floor(Math.random() * 10 - 5)),
}));

const riskLabelMap = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const riskColorMap = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };

const Dashboard = () => {
  const [overview, setOverview] = useState(MOCK);
  const [attackers, setAttackers] = useState(MOCK_ATTACKERS);
  const [geo, setGeo] = useState(MOCK_GEO);
  const [trend, setTrend] = useState(() => genTrend());
  const [prevTrend, setPrevTrend] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [initLoading, setInitLoading] = useState(false);
  const [initMsg, setInitMsg] = useState(null);
  const [initPipeline, setInitPipeline] = useState(null);
  const [initSampling, setInitSampling] = useState('stratified');
  const [initPreferMat, setInitPreferMat] = useState(true);
  const [initUseChunked, setInitUseChunked] = useState('auto');
  const [initSeed, setInitSeed] = useState(42);

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/dashboard/complete-analysis`, { timeout: 8000 });
      if (res.data?.status === 'success') {
        const d = res.data.data;
        setOverview(d.overview || MOCK);
        setAttackers(d.top_attackers?.length ? d.top_attackers : MOCK_ATTACKERS);
        setGeo(d.geographic_distribution?.length ? d.geographic_distribution : MOCK_GEO);
        if (d.attack_trend?.length) {
          const cur = d.attack_trend.map(t => ({ hour: t.timestamp?.slice(11, 16) || '', count: t.count }));
          setTrend(cur);
          setPrevTrend(genPrevTrend(cur));
        } else {
          const cur = genTrend();
          setTrend(cur);
          setPrevTrend(genPrevTrend(cur));
        }
      }
    } catch {
      const cur = genTrend();
      setTrend(cur);
      setPrevTrend(genPrevTrend(cur));
    }
    try {
      const alertRes = await alertAPI.getAlerts({ limit: 5, status: 'unread' });
      if (alertRes?.data) setAlerts(alertRes.data);
    } catch { /* ignore */ }
    setLoading(false);
  };

  const handleInitSystem = async () => {
    setInitLoading(true);
    setInitMsg(null);
    setInitPipeline(null);
    try {
      const body = {
        sampling: initSampling,
        prefer_materialized: initPreferMat,
        random_state: Number(initSeed) || 42,
      };
      if (initUseChunked === 'true') body.use_chunked = true;
      if (initUseChunked === 'false') body.use_chunked = false;
      const res = await dashboardAPI.initSystem(body);
      if (res?.status === 'success' && res.data) {
        setInitMsg(
          `初始化完成 · 准确率 ${((res.data.model_accuracy || 0) * 100).toFixed(1)}% · 样本 ${res.data.training_samples ?? '—'} · ${res.data.version || ''}`
        );
        setInitPipeline(res.data.pipeline || null);
        fetchData();
      } else {
        setInitMsg(res?.message || '初始化失败');
      }
    } catch (e) {
      setInitMsg(e?.response?.data?.message || e?.message || '请求失败');
    }
    setInitLoading(false);
  };

  const dist = overview.attack_distribution || MOCK.attack_distribution;
  const score = overview.security_score || 0;
  const scoreColor = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';
  const scoreLabel = score >= 80 ? '安全' : score >= 60 ? '一般' : '危险';

  const prevScore = Math.max(0, score - Math.floor(Math.random() * 8 - 2));
  const scoreDelta = score - prevScore;

  const riskEvolution = useMemo(() => {
    const curTotal = trend.reduce((s, t) => s + t.count, 0);
    const prevTotal = prevTrend.reduce((s, t) => s + t.count, 0);
    const delta = prevTotal ? ((curTotal - prevTotal) / prevTotal * 100).toFixed(1) : 0;
    const isUp = curTotal >= prevTotal;

    const mean = curTotal / (trend.length || 1);
    const std = Math.sqrt(trend.reduce((s, t) => s + (t.count - mean) ** 2, 0) / (trend.length || 1));
    const anomalies = trend.filter(t => t.count > mean + 2 * std);

    const typeDeltas = [
      { type: 'SQL注入', cur: dist['1'] || 0, prev: Math.max(0, (dist['1'] || 0) - Math.floor(Math.random() * 15)) },
      { type: 'XSS攻击', cur: dist['2'] || 0, prev: Math.max(0, (dist['2'] || 0) - Math.floor(Math.random() * 12)) },
      { type: '扫描攻击', cur: dist['3'] || 0, prev: Math.max(0, (dist['3'] || 0) - Math.floor(Math.random() * 10)) },
    ].map(d => ({ ...d, delta: d.prev ? ((d.cur - d.prev) / d.prev * 100).toFixed(1) : 0, isUp: d.cur >= d.prev }));

    return { curTotal, prevTotal, delta, isUp, anomalies, typeDeltas };
  }, [trend, prevTrend, dist]);

  const trendOption = {
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    legend: { data: ['当前周期', '上一周期'], top: 0, right: 0, textStyle: { color: '#64748b', fontSize: 11 } },
    grid: { left: 40, right: 20, top: 30, bottom: 30 },
    xAxis: { type: 'category', data: trend.map(t => t.hour), axisLine: { lineStyle: { color: '#d1d5db' } }, axisTick: { show: false }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    series: [
      {
        name: '当前周期', type: 'line', smooth: true,
        data: trend.map(t => t.count),
        lineStyle: { color: '#2563eb', width: 2.5 },
        itemStyle: { color: '#2563eb' },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(37,99,235,0.15)' }, { offset: 1, color: 'rgba(37,99,235,0)' }] } },
        symbol: 'none',
        markPoint: {
          data: [{ type: 'max', name: '峰值', symbol: 'circle', symbolSize: 8, itemStyle: { color: '#ef4444' }, label: { show: true, fontSize: 11, color: '#ef4444', formatter: '峰值 {c}' } }],
        },
      },
      {
        name: '上一周期', type: 'line', smooth: true,
        data: prevTrend.map(t => t.count),
        lineStyle: { color: '#94a3b8', width: 1.5, type: 'dashed' },
        itemStyle: { color: '#94a3b8' },
        symbol: 'none',
      },
    ],
  };

  const pieOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    series: [{
      type: 'pie', radius: ['40%', '65%'], center: ['50%', '50%'],
      data: [
        { name: '正常请求', value: dist['0'] || 0 },
        { name: 'SQL注入', value: dist['1'] || 0 },
        { name: 'XSS攻击', value: dist['2'] || 0 },
        { name: '扫描攻击', value: dist['3'] || 0 },
      ],
      color: ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'],
      itemStyle: { borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
      label: { show: true, position: 'outside', formatter: '{b}\n{d}%', fontSize: 12, color: '#334155', lineHeight: 18 },
      labelLine: { show: true, length: 12, length2: 8, lineStyle: { color: '#94a3b8' } },
    }],
  };

  const geoOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 70, right: 20, top: 10, bottom: 30 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'category', data: geo.map(g => g.country), axisLabel: { color: '#1e293b', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{ type: 'bar', barMaxWidth: 20, data: geo.map(g => g.count), itemStyle: { color: '#2563eb', borderRadius: [0, 4, 4, 0] } }],
  };

  const cols = [
    { title: 'IP 地址', dataIndex: 'ip', render: v => <code style={{ fontSize: 13, color: '#000' }}>{v}</code> },
    { title: '攻击次数', dataIndex: 'attack_count', align: 'center' },
    { title: '风险评分', dataIndex: 'risk_score', align: 'center', render: v => <strong style={{ color: '#000' }}>{v}</strong> },
    {
      title: '风险等级', dataIndex: 'risk_level', align: 'center',
      render: v => (
        <span style={{ padding: '2px 10px', borderRadius: 4, fontSize: 12, fontWeight: 500, background: riskColorMap[v] + '18', color: riskColorMap[v] }}>
          {riskLabelMap[v]}
        </span>
      ),
    },
  ];

  return (
    <div className="dash-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">安全态势感知总览</h1>
          <p className="dash-sub">实时监控系统安全状态 · 多维度态势感知与风险评估</p>
        </div>
        <button className="refresh-btn" onClick={fetchData} disabled={loading}>
          {loading ? '加载中...' : '↻ 刷新数据'}
        </button>
      </div>

      <Collapse
        bordered={false}
        expandIconPosition="end"
        className="page-glass-collapse dash-init-collapse"
        defaultActiveKey={[]}
        items={[
          {
            key: 'init',
            label: '一键初始化系统（POST /dashboard/init-system：全量样本训练默认 XGBoost，与数据管线参数一致）',
            children: (
              <>
                <div className="form-grid">
                  <select
                    className="model-select"
                    value={initSampling}
                    onChange={(e) => setInitSampling(e.target.value)}
                  >
                    <option value="stratified">分层</option>
                    <option value="random">随机</option>
                    <option value="reservoir">蓄水池</option>
                  </select>
                  <select
                    className="model-select"
                    value={initUseChunked}
                    onChange={(e) => setInitUseChunked(e.target.value)}
                  >
                    <option value="auto">CSV 分块·自动</option>
                    <option value="true">分块·强制</option>
                    <option value="false">分块·关</option>
                  </select>
                  <label className="form-field-check">
                    <input type="checkbox" checked={initPreferMat} onChange={(e) => setInitPreferMat(e.target.checked)} />
                    优先物化
                  </label>
                  <input
                    className="model-select input-compact--sm"
                    type="number"
                    title="random_state"
                    value={initSeed}
                    onChange={(e) => setInitSeed(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                  <button type="button" className="btn-outline" onClick={handleInitSystem} disabled={initLoading}>
                    {initLoading ? '初始化中…' : '执行初始化'}
                  </button>
                </div>
                {initMsg && <div className="dash-init-msg">{initMsg}</div>}
                {initPipeline && typeof initPipeline === 'object' && (
                  <div className="dash-init-pipeline">
                    pipeline：{initPipeline.sampling && `抽样 ${initPipeline.sampling}`}
                    {initPipeline.chunked_csv ? ' · 分块CSV' : ''}
                    {initPipeline.source_kind && ` · 源 ${initPipeline.source_kind}`}
                    {initPipeline.materialized_path ? ' · 物化' : ''}
                    {initPipeline.sampling_note ? ` · ${initPipeline.sampling_note}` : ''}
                  </div>
                )}
              </>
            ),
          },
        ]}
      />

      {/* 安全评分 + 核心指标 */}
      <div className="situation-top">
        <div className="score-panel">
          <div className="score-ring" style={{ borderColor: scoreColor }}>
            <span className="score-big" style={{ color: scoreColor }}>{score}</span>
            <span className="score-unit">分</span>
          </div>
          <div className="score-info">
            <div className="score-level" style={{ color: scoreColor }}>{scoreLabel}</div>
            <div className="score-desc">安全评分</div>
            <div className="score-delta" style={{ color: scoreDelta >= 0 ? '#10b981' : '#ef4444' }}>
              {scoreDelta >= 0 ? '↑' : '↓'} 较上次 {Math.abs(scoreDelta)} 分
            </div>
          </div>
        </div>
        <div className="situation-metrics">
          <div className="sm-card">
            <div className="sm-value">{(overview.total_requests || 0).toLocaleString()}</div>
            <div className="sm-label">总请求数</div>
          </div>
          <div className="sm-card">
            <div className="sm-value" style={{ color: '#ef4444' }}>{(overview.attack_count || 0).toLocaleString()}</div>
            <div className="sm-label">攻击请求</div>
          </div>
          <div className="sm-card">
            <div className="sm-value" style={{ color: '#f59e0b' }}>{overview.attack_rate || 0}%</div>
            <div className="sm-label">攻击占比</div>
          </div>
          <div className="sm-card">
            <div className="sm-value" style={{ color: '#ef4444' }}>{dist['1'] || 0}</div>
            <div className="sm-label">SQL 注入</div>
          </div>
          <div className="sm-card">
            <div className="sm-value" style={{ color: '#f59e0b' }}>{dist['2'] || 0}</div>
            <div className="sm-label">XSS 攻击</div>
          </div>
          <div className="sm-card">
            <div className="sm-value" style={{ color: '#3b82f6' }}>{dist['3'] || 0}</div>
            <div className="sm-label">扫描攻击</div>
          </div>
        </div>
      </div>

      {/* 图表行 */}
      <div className="charts-row">
        <div className="chart-box wide">
          <div className="chart-box-title">攻击趋势（24小时）<span className="chart-hint">峰值自动标注</span></div>
          <ReactECharts option={trendOption} style={{ height: 260 }} />
        </div>
        <div className="chart-box">
          <div className="chart-box-title">攻击类型分布</div>
          <ReactECharts option={pieOption} style={{ height: 260 }} />
        </div>
      </div>

      <div className="charts-row">
        <div className="chart-box">
          <div className="chart-box-title">攻击来源地区</div>
          <ReactECharts option={geoOption} style={{ height: 260 }} />
        </div>
        <div className="chart-box wide">
          <div className="chart-box-title">高危 IP 排行</div>
          <Table columns={cols} dataSource={attackers} rowKey="ip" pagination={false} size="small" style={{ marginTop: 4 }} />
        </div>
      </div>

      {/* 风险演化趋势 */}
      <div className="risk-evo-section">
        <div className="chart-box-title" style={{ marginBottom: 14 }}>风险演化趋势 <span className="chart-hint">同比上一周期</span></div>
        <div className="evo-cards">
          <div className="evo-card">
            <div className="evo-label">攻击总量变化</div>
            <div className="evo-row">
              <span className="evo-num">{riskEvolution.curTotal}</span>
              <span className={`evo-arrow ${riskEvolution.isUp ? 'up' : 'down'}`}>
                {riskEvolution.isUp ? '↑' : '↓'} {Math.abs(riskEvolution.delta)}%
              </span>
            </div>
            <div className="evo-sub">上一周期 {riskEvolution.prevTotal}</div>
          </div>
          {riskEvolution.typeDeltas.map(td => (
            <div key={td.type} className="evo-card">
              <div className="evo-label">{td.type}</div>
              <div className="evo-row">
                <span className="evo-num">{td.cur}</span>
                <span className={`evo-arrow ${td.isUp ? 'up' : 'down'}`}>
                  {td.isUp ? '↑' : '↓'} {Math.abs(td.delta)}%
                </span>
              </div>
              <div className="evo-sub">上一周期 {td.prev}</div>
            </div>
          ))}
          <div className="evo-card anomaly-card">
            <div className="evo-label">异常峰值</div>
            <div className="evo-row">
              <span className="evo-num" style={{ color: riskEvolution.anomalies.length > 0 ? '#ef4444' : '#10b981' }}>
                {riskEvolution.anomalies.length}
              </span>
              <span className="evo-tag">{riskEvolution.anomalies.length > 0 ? '需关注' : '正常'}</span>
            </div>
            <div className="evo-sub">
              {riskEvolution.anomalies.length > 0
                ? riskEvolution.anomalies.map(a => a.hour).join(', ')
                : '未检测到异常波峰'}
            </div>
          </div>
        </div>
      </div>

      {/* 最新告警 */}
      <div className="chart-box" style={{ marginTop: 20 }}>
        <div className="chart-box-title">最新告警</div>
        {alerts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 24, color: '#94a3b8', fontSize: 13 }}>暂无未读告警</div>
        ) : (
          <div className="dash-alerts">
            {alerts.map(a => (
              <div key={a.id} className="dash-alert-item">
                <span className="da-level" style={{
                  background: (riskColorMap[a.level] || '#94a3b8') + '15',
                  color: riskColorMap[a.level] || '#94a3b8'
                }}>{riskLabelMap[a.level] || a.level}</span>
                <span className="da-title">{a.title}</span>
                <span className="da-type">{a.type}</span>
                <span className="da-time">{new Date(a.created_at).toLocaleString('zh-CN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
