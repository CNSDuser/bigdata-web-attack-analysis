import React, { useState, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
import { API_BASE } from '../config';
import { uploadAPI } from '../services/api';
import './Reports.css';

const MOCK_REPORT = {
  total_attacks: 287,
  attack_distribution: { '正常请求': 713, 'SQL注入': 98, 'XSS攻击': 112, '扫描攻击': 77 },
  risk_summary: { low: 77, medium: 112, high: 98, critical: 0 },
  top_attackers: [
    { ip: '192.168.12.45', attack_count: 34, risk_score: 92, risk_level: 'critical' },
    { ip: '10.0.0.78', attack_count: 27, risk_score: 85, risk_level: 'high' },
    { ip: '172.16.8.23', attack_count: 19, risk_score: 74, risk_level: 'high' },
    { ip: '192.168.5.101', attack_count: 15, risk_score: 61, risk_level: 'medium' },
    { ip: '10.10.1.200', attack_count: 9, risk_score: 45, risk_level: 'medium' },
  ],
  recommendations: [
    '强化数据库安全防护，所有 SQL 查询使用参数化语句',
    '实施内容安全策略（CSP），对所有用户输入进行严格编码',
    '配置访问频率限制（Rate Limiting）和 IP 黑名单机制',
    '建议部署 Web 应用防火墙（WAF）拦截已知攻击特征',
    '定期更新安全规则库，持续监控异常访问日志',
  ],
  security_score: 71,
  report_time: new Date().toISOString(),
};

const riskColorMap = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabelMap = { critical: '严重', high: '高危', medium: '中危', low: '低危' };

const Reports = () => {
  const [report, setReport] = useState(MOCK_REPORT);
  const [loading, setLoading] = useState(false);

  useEffect(() => { fetchReport(); }, []);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const dataRes = await axios.post(`${API_BASE}/data/generate`, { n_samples: 200 }, { timeout: 8000 });
      const logs = dataRes.data?.data?.sample || [];
      const attacks = logs.map(l => ({ ip: l.ip, url: l.url, timestamp: l.timestamp, attack_type: l.label }));
      if (attacks.length) {
        const res = await axios.post(`${API_BASE}/analysis/security-report`, { attacks }, { timeout: 10000 });
        if (res.data?.status === 'success') setReport({ ...MOCK_REPORT, ...res.data.data });
      }
    } catch { /* 使用模拟数据 */ }
    setLoading(false);
  };

  const handleExportJSON = async () => {
    try {
      const res = await uploadAPI.exportJSON([], report);
      const blob = res instanceof Blob ? res : new Blob([JSON.stringify(res)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `security_report_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* ignore */ }
  };

  const handleExportIPCSV = async () => {
    try {
      const res = await uploadAPI.exportIPList(report.top_attackers || []);
      const blob = res instanceof Blob ? res : new Blob([JSON.stringify(res)], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `high_risk_ips_${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* ignore */ }
  };

  const dist = report.attack_distribution || {};
  const pieOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    legend: { orient: 'vertical', right: 10, top: 'center', textStyle: { color: '#1e293b', fontSize: 13 } },
    series: [{
      type: 'pie', radius: ['45%', '72%'], center: ['38%', '50%'],
      data: Object.entries(dist).map(([k, v]) => ({ name: k, value: v })),
      color: ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'],
      itemStyle: { borderRadius: 6, borderWidth: 0 },
      label: { show: false },
    }],
  };

  const riskDist = report.risk_summary || {};
  const riskOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {c}', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    series: [{
      type: 'pie', radius: ['45%', '72%'],
      data: [
        { name: '低危', value: riskDist.low || 0 },
        { name: '中危', value: riskDist.medium || 0 },
        { name: '高危', value: riskDist.high || 0 },
        { name: '严重', value: riskDist.critical || 0 },
      ],
      color: ['#10b981', '#f59e0b', '#f97316', '#ef4444'],
      itemStyle: { borderRadius: 6, borderWidth: 0 },
      label: {
        show: true,
        formatter: '{name|{b}}\n{pct|{d}%}',
        rich: {
          name: { fontSize: 12, color: '#334155', lineHeight: 20 },
          pct: { fontSize: 12, color: '#64748b', lineHeight: 18 }
        }
      },
      labelLine: { show: true, lineStyle: { color: '#94a3b8' } },
    }],
  };

  const score = report.security_score || 71;
  const scoreColor = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';
  const scoreLabel = score >= 80 ? '安全' : score >= 60 ? '一般' : '危险';

  return (
    <div className="reports-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">安全报告</h1>
          <p className="dash-sub">系统安全状态综合评估 · 生成于 {new Date(report.report_time || Date.now()).toLocaleString('zh-CN')}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn-outline" onClick={handleExportJSON}>导出 JSON</button>
          <button className="btn-outline" onClick={handleExportIPCSV}>导出高危 IP</button>
          <button className="btn-outline" onClick={fetchReport} disabled={loading}>{loading ? '生成中...' : '↻ 重新生成'}</button>
        </div>
      </div>

      {/* 摘要 */}
      <div className="report-summary">
        <div className="summary-score">
          <div className="score-circle" style={{ borderColor: scoreColor }}>
            <span className="score-num" style={{ color: scoreColor }}>{score}</span>
            <span className="score-unit">分</span>
          </div>
          <div className="score-label" style={{ color: scoreColor }}>{scoreLabel}</div>
          <div className="score-desc">安全评分</div>
        </div>
        <div className="summary-stats">
          <div className="summary-stat">
            <div className="ss-value">{report.total_attacks || 0}</div>
            <div className="ss-label">检测到攻击</div>
          </div>
          <div className="summary-stat">
            <div className="ss-value" style={{ color: '#ef4444' }}>{(riskDist.high || 0) + (riskDist.critical || 0)}</div>
            <div className="ss-label">高危及以上</div>
          </div>
          <div className="summary-stat">
            <div className="ss-value" style={{ color: '#f59e0b' }}>{riskDist.medium || 0}</div>
            <div className="ss-label">中危</div>
          </div>
          <div className="summary-stat">
            <div className="ss-value" style={{ color: '#10b981' }}>{riskDist.low || 0}</div>
            <div className="ss-label">低危</div>
          </div>
        </div>
      </div>

      <div className="reports-grid">
        <div className="chart-box">
          <div className="chart-box-title">攻击类型分布</div>
          <ReactECharts option={pieOption} style={{ height: 260 }} />
        </div>
        <div className="chart-box">
          <div className="chart-box-title">风险等级分布</div>
          <ReactECharts option={riskOption} style={{ height: 260 }} />
        </div>
      </div>

      <div className="reports-grid">
        <div className="chart-box">
          <div className="chart-box-title">高危 IP 列表</div>
          <div className="ip-list">
            {(report.top_attackers || []).map((item, i) => (
              <div key={i} className="ip-row">
                <span className="ip-rank">{i + 1}</span>
                <code className="ip-addr">{item.ip}</code>
                <span className="ip-count">{item.attack_count} 次</span>
                <div className="ip-score-bar">
                  <div className="ip-score-fill" style={{ width: `${item.risk_score}%`, background: riskColorMap[item.risk_level] }}></div>
                </div>
                <span className="ip-score-num" style={{ color: riskColorMap[item.risk_level] }}>{item.risk_score}</span>
                <span className="ip-level" style={{ background: riskColorMap[item.risk_level] + '18', color: riskColorMap[item.risk_level] }}>
                  {riskLabelMap[item.risk_level]}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="chart-box">
          <div className="chart-box-title">安全建议</div>
          <div className="rec-list">
            {(report.recommendations || []).map((rec, i) => (
              <div key={i} className="rec-item">
                <div className="rec-num">{i + 1}</div>
                <div className="rec-text">{rec}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Reports;
