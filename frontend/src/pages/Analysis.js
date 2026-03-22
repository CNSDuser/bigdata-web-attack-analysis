import React, { useState, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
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

const Analysis = () => {
  const [timeRange, setTimeRange] = useState('24H');
  const [hourly, setHourly] = useState(MOCK_HOURLY);
  const [daily, setDaily] = useState(MOCK_DAILY);
  const [sources, setSources] = useState(MOCK_SOURCES);
  const [loading, setLoading] = useState(false);

  useEffect(() => { fetchData(); }, [timeRange]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const dataRes = await axios.post('http://localhost:5000/api/data/generate', { n_samples: 200 }, { timeout: 8000 });
      const logs = dataRes.data?.data?.sample || [];
      const attacks = logs.map(l => ({ ip: l.ip, url: l.url, timestamp: l.timestamp, attack_type: l.label }));
      if (attacks.length) {
        const [patternRes, sourceRes] = await Promise.all([
          axios.post('http://localhost:5000/api/analysis/time-pattern', { attacks }, { timeout: 8000 }),
          axios.post('http://localhost:5000/api/analysis/attack-source', { attacks }, { timeout: 8000 }),
        ]);
        if (patternRes.data?.data?.hourly?.length) setHourly(patternRes.data.data.hourly);
        if (patternRes.data?.data?.daily?.length) setDaily(patternRes.data.data.daily);
        if (sourceRes.data?.data?.length) setSources(sourceRes.data.data);
      }
    } catch { /* 使用模拟数据 */ }
    setLoading(false);
  };

  const hourlyOption = {
    tooltip: { trigger: 'axis', backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 40, right: 20, top: 16, bottom: 30 },
    xAxis: { type: 'category', data: hourly.map(h => `${String(h.hour).padStart(2,'0')}:00`), axisLabel: { color: '#9ca3af', fontSize: 10, rotate: 45 }, axisLine: { lineStyle: { color: '#e5e7eb' } }, axisTick: { show: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    series: [{
      type: 'bar', barMaxWidth: 20,
      data: hourly.map(h => h.count),
      itemStyle: { color: '#2563eb', borderRadius: [3, 3, 0, 0] },
    }],
  };

  const dailyOption = {
    tooltip: { trigger: 'axis', backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 40, right: 20, top: 16, bottom: 30 },
    xAxis: { type: 'category', data: daily.map(d => d.day), axisLabel: { color: '#9ca3af', fontSize: 12 }, axisLine: { lineStyle: { color: '#e5e7eb' } }, axisTick: { show: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    series: [{
      type: 'line', smooth: true,
      data: daily.map(d => d.count),
      lineStyle: { color: '#10b981', width: 2.5 },
      itemStyle: { color: '#10b981' },
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(16,185,129,0.15)' }, { offset: 1, color: 'rgba(16,185,129,0)' }] } },
      symbol: 'circle', symbolSize: 6,
    }],
  };

  const sourceOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 110, right: 20, top: 10, bottom: 10 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    yAxis: { type: 'category', data: sources.slice(0, 7).map(s => s.ip), axisLabel: { color: '#374151', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 18,
      data: sources.slice(0, 7).map(s => s.count),
      itemStyle: { color: '#f59e0b', borderRadius: [0, 4, 4, 0] },
    }],
  };

  const typeColorMap = { 'SQL注入': '#ef4444', 'XSS攻击': '#f59e0b', '扫描攻击': '#3b82f6', '正常请求': '#10b981' };

  return (
    <div className="analysis-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">数据分析</h1>
          <p className="dash-sub">攻击行为模式深度分析</p>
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

      <div className="analysis-grid-2">
        <div className="chart-box">
          <div className="chart-box-title">攻击来源 TOP 7</div>
          <ReactECharts option={sourceOption} style={{ height: 280 }} />
        </div>
        <div className="chart-box">
          <div className="chart-box-title">攻击来源详情</div>
          <div className="source-list">
            {sources.slice(0, 7).map((s, i) => (
              <div key={i} className="source-row">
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
    </div>
  );
};

export default Analysis;
