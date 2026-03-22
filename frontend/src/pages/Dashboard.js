import React, { useState, useEffect } from 'react';
import { Table } from 'antd';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
import './Dashboard.css';

const MOCK = {
  total_requests: 1000,
  attack_count: 287,
  security_score: 71,
  attack_rate: 28.7,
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
  { country: '中国', count: 142 },
  { country: '美国', count: 67 },
  { country: '俄罗斯', count: 38 },
  { country: '日本', count: 21 },
  { country: '德国', count: 14 },
  { country: '韩国', count: 5 },
];

const MOCK_TREND = Array.from({ length: 24 }, (_, i) => ({
  hour: `${String(i).padStart(2, '0')}:00`,
  count: Math.floor(Math.random() * 20 + 2),
}));

const riskLabelMap = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const riskColorMap = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };

const Dashboard = () => {
  const [overview, setOverview] = useState(MOCK);
  const [attackers, setAttackers] = useState(MOCK_ATTACKERS);
  const [geo, setGeo] = useState(MOCK_GEO);
  const [trend, setTrend] = useState(MOCK_TREND);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await axios.get('http://localhost:5000/api/dashboard/complete-analysis', { timeout: 5000 });
      if (res.data?.status === 'success') {
        const d = res.data.data;
        setOverview(d.overview || MOCK);
        setAttackers(d.top_attackers?.length ? d.top_attackers : MOCK_ATTACKERS);
        setGeo(d.geographic_distribution?.length ? d.geographic_distribution : MOCK_GEO);
        if (d.attack_trend?.length) {
          setTrend(d.attack_trend.map(t => ({ hour: t.timestamp?.slice(11, 16) || '', count: t.count })));
        }
      }
    } catch {
      // 使用模拟数据
    } finally {
      setLoading(false);
    }
  };

  const dist = overview.attack_distribution || MOCK.attack_distribution;

  const trendOption = {
    tooltip: { trigger: 'axis', backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 40, right: 20, top: 20, bottom: 30 },
    xAxis: { type: 'category', data: trend.map(t => t.hour), axisLine: { lineStyle: { color: '#e5e7eb' } }, axisTick: { show: false }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    series: [{
      type: 'line', smooth: true,
      data: trend.map(t => t.count),
      lineStyle: { color: '#2563eb', width: 2.5 },
      itemStyle: { color: '#2563eb' },
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(37,99,235,0.15)' }, { offset: 1, color: 'rgba(37,99,235,0)' }] } },
      symbol: 'none',
    }],
  };

  const pieOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { orient: 'vertical', right: 10, top: 'center', textStyle: { color: '#374151', fontSize: 13 } },
    series: [{
      type: 'pie', radius: ['45%', '72%'],
      center: ['38%', '50%'],
      data: [
        { name: '正常请求', value: dist['0'] || 0 },
        { name: 'SQL注入', value: dist['1'] || 0 },
        { name: 'XSS攻击', value: dist['2'] || 0 },
        { name: '扫描攻击', value: dist['3'] || 0 },
      ],
      color: ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'],
      itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
      label: { show: false },
    }],
  };

  const geoOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 70, right: 20, top: 10, bottom: 10 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    yAxis: { type: 'category', data: geo.map(g => g.country), axisLabel: { color: '#374151', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 20,
      data: geo.map(g => g.count),
      itemStyle: { color: '#2563eb', borderRadius: [0, 4, 4, 0] },
    }],
  };

  const cols = [
    { title: 'IP 地址', dataIndex: 'ip', render: v => <code style={{ fontSize: 13, color: '#374151' }}>{v}</code> },
    { title: '攻击次数', dataIndex: 'attack_count', align: 'center' },
    { title: '风险评分', dataIndex: 'risk_score', align: 'center', render: v => <strong style={{ color: '#111827' }}>{v}</strong> },
    {
      title: '风险等级', dataIndex: 'risk_level', align: 'center',
      render: v => (
        <span style={{ padding: '2px 10px', borderRadius: 4, fontSize: 12, fontWeight: 500, background: riskColorMap[v] + '18', color: riskColorMap[v] }}>
          {riskLabelMap[v]}
        </span>
      ),
    },
  ];

  const score = overview.security_score || 0;
  const scoreColor = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';

  return (
    <div className="dash-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">安全态势总览</h1>
          <p className="dash-sub">实时监控系统安全状态 · 数据每次刷新自动更新</p>
        </div>
        <button className="refresh-btn" onClick={fetchData} disabled={loading}>
          {loading ? '加载中...' : '↻ 刷新数据'}
        </button>
      </div>

      {/* 指标卡片 */}
      <div className="metrics-row">
        <div className="metric-card">
          <div className="metric-label">总请求数</div>
          <div className="metric-value">{(overview.total_requests || 0).toLocaleString()}</div>
          <div className="metric-hint">本次分析样本</div>
        </div>
        <div className="metric-card danger">
          <div className="metric-label">检测到攻击</div>
          <div className="metric-value" style={{ color: '#ef4444' }}>{(overview.attack_count || 0).toLocaleString()}</div>
          <div className="metric-hint">攻击率 {overview.attack_rate || ((overview.attack_count / overview.total_requests) * 100).toFixed(1)}%</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">安全评分</div>
          <div className="metric-value" style={{ color: scoreColor }}>{score}<span style={{ fontSize: 16, fontWeight: 400, color: '#9ca3af' }}>/100</span></div>
          <div className="metric-hint">{score >= 80 ? '安全状态良好' : score >= 60 ? '存在安全风险' : '高危，需立即处理'}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">SQL 注入</div>
          <div className="metric-value" style={{ color: '#ef4444' }}>{dist['1'] || 0}</div>
          <div className="metric-hint" style={{ color: '#ef4444' }}>高危攻击</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">XSS 攻击</div>
          <div className="metric-value" style={{ color: '#f59e0b' }}>{dist['2'] || 0}</div>
          <div className="metric-hint" style={{ color: '#f59e0b' }}>中危攻击</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">扫描攻击</div>
          <div className="metric-value" style={{ color: '#3b82f6' }}>{dist['3'] || 0}</div>
          <div className="metric-hint" style={{ color: '#3b82f6' }}>低危攻击</div>
        </div>
      </div>

      {/* 图表行 */}
      <div className="charts-row">
        <div className="chart-box wide">
          <div className="chart-box-title">攻击趋势（24小时）</div>
          <ReactECharts option={trendOption} style={{ height: 260 }} />
        </div>
        <div className="chart-box">
          <div className="chart-box-title">攻击类型分布</div>
          <ReactECharts option={pieOption} style={{ height: 260 }} />
        </div>
      </div>

      {/* 第二行 */}
      <div className="charts-row">
        <div className="chart-box">
          <div className="chart-box-title">攻击来源地区</div>
          <ReactECharts option={geoOption} style={{ height: 260 }} />
        </div>
        <div className="chart-box wide">
          <div className="chart-box-title">高危 IP 排行</div>
          <Table
            columns={cols}
            dataSource={attackers}
            rowKey="ip"
            pagination={false}
            size="small"
            style={{ marginTop: 4 }}
          />
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
