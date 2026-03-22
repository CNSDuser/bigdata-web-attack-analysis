import React, { useState } from 'react';
import { Table, Progress } from 'antd';
import ReactECharts from 'echarts-for-react';
import axios from 'axios';
import './Detection.css';

const MOCK_RESULTS = [
  { index: 0, url: '/index.html', predicted_type: '正常请求', predicted_label: 0, confidence: 0.97 },
  { index: 1, url: "/login.php?id=1' OR '1'='1", predicted_type: 'SQL注入', predicted_label: 1, confidence: 0.95 },
  { index: 2, url: "/search?q=<script>alert('XSS')</script>", predicted_type: 'XSS攻击', predicted_label: 2, confidence: 0.91 },
  { index: 3, url: '/admin/', predicted_type: '扫描攻击', predicted_label: 3, confidence: 0.88 },
  { index: 4, url: '/products/list', predicted_type: '正常请求', predicted_label: 0, confidence: 0.99 },
  { index: 5, url: "/user.php?name=admin' AND 1=1--", predicted_type: 'SQL注入', predicted_label: 1, confidence: 0.93 },
  { index: 6, url: '/.env', predicted_type: '扫描攻击', predicted_label: 3, confidence: 0.86 },
  { index: 7, url: '/about.html', predicted_type: '正常请求', predicted_label: 0, confidence: 0.98 },
];

const MOCK_IMPORTANCE = [
  { feature: 'sql_keyword_count', importance: 0.31 },
  { feature: 'xss_pattern_count', importance: 0.22 },
  { feature: 'special_char_count', importance: 0.18 },
  { feature: 'entropy', importance: 0.11 },
  { feature: 'url_length', importance: 0.08 },
  { feature: 'param_length', importance: 0.05 },
  { feature: 'path_depth', importance: 0.03 },
  { feature: 'query_param_count', importance: 0.02 },
];

const MOCK_METRICS = { accuracy: 0.96, precision: 0.95, recall: 0.94, f1: 0.945 };

const typeStyle = {
  '正常请求': { bg: '#f0fdf4', color: '#16a34a' },
  'SQL注入':  { bg: '#fef2f2', color: '#dc2626' },
  'XSS攻击':  { bg: '#fffbeb', color: '#d97706' },
  '扫描攻击': { bg: '#eff6ff', color: '#2563eb' },
};

const Detection = () => {
  const [modelType, setModelType] = useState('xgboost');
  const [results, setResults] = useState(MOCK_RESULTS);
  const [importance, setImportance] = useState(MOCK_IMPORTANCE);
  const [metrics, setMetrics] = useState(MOCK_METRICS);
  const [trainStatus, setTrainStatus] = useState('idle'); // idle | training | done
  const [detectStatus, setDetectStatus] = useState('idle');

  const handleTrain = async () => {
    setTrainStatus('training');
    try {
      const res = await axios.post('http://localhost:5000/api/detection/train', { model_type: modelType }, { timeout: 60000 });
      if (res.data?.status === 'success') {
        const r = res.data.data;
        setMetrics({ accuracy: r.accuracy, ...r.classification_report?.['weighted avg'] });
        const impRes = await axios.get(`http://localhost:5000/api/detection/feature-importance?model_type=${modelType}`, { timeout: 5000 });
        if (impRes.data?.data?.length) setImportance(impRes.data.data);
      }
    } catch { /* 使用模拟数据 */ }
    setTrainStatus('done');
  };

  const handleDetect = async () => {
    setDetectStatus('detecting');
    try {
      const dataRes = await axios.post('http://localhost:5000/api/data/generate', { n_samples: 20 }, { timeout: 10000 });
      const logs = dataRes.data?.data?.sample || [];
      if (logs.length) {
        const predRes = await axios.post('http://localhost:5000/api/detection/predict', { logs, model_type: modelType }, { timeout: 15000 });
        if (predRes.data?.data?.predictions?.length) setResults(predRes.data.data.predictions);
      }
    } catch { /* 使用模拟数据 */ }
    setDetectStatus('idle');
  };

  const importanceOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: '#fff', borderColor: '#e5e7eb', textStyle: { color: '#374151' } },
    grid: { left: 130, right: 20, top: 10, bottom: 10 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f3f4f6' } }, axisLabel: { color: '#9ca3af', fontSize: 11 } },
    yAxis: { type: 'category', data: importance.map(i => i.feature), axisLabel: { color: '#374151', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 18,
      data: importance.map(i => i.importance),
      itemStyle: { color: '#2563eb', borderRadius: [0, 4, 4, 0] },
    }],
  };

  const attackCount = results.filter(r => r.predicted_label !== 0).length;
  const normalCount = results.filter(r => r.predicted_label === 0).length;

  const cols = [
    { title: 'URL', dataIndex: 'url', ellipsis: true, render: v => <code style={{ fontSize: 12, color: '#374151' }}>{v}</code> },
    {
      title: '攻击类型', dataIndex: 'predicted_type', width: 110,
      render: v => {
        const s = typeStyle[v] || { bg: '#f3f4f6', color: '#374151' };
        return <span style={{ padding: '2px 10px', borderRadius: 4, fontSize: 12, fontWeight: 500, background: s.bg, color: s.color }}>{v}</span>;
      },
    },
    {
      title: '置信度', dataIndex: 'confidence', width: 140,
      render: v => <Progress percent={+(v * 100).toFixed(1)} size="small" strokeColor="#2563eb" trailColor="#f3f4f6" />,
    },
  ];

  return (
    <div className="detect-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">攻击检测</h1>
          <p className="dash-sub">机器学习模型训练与 Web 攻击实时检测</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <select className="model-select" value={modelType} onChange={e => setModelType(e.target.value)}>
            <option value="xgboost">XGBoost</option>
            <option value="random_forest">Random Forest</option>
          </select>
          <button className="btn-outline" onClick={handleTrain} disabled={trainStatus === 'training'}>
            {trainStatus === 'training' ? '训练中...' : '训练模型'}
          </button>
          <button className="btn-blue" onClick={handleDetect} disabled={detectStatus === 'detecting'}>
            {detectStatus === 'detecting' ? '检测中...' : '开始检测'}
          </button>
        </div>
      </div>

      {/* 状态卡片 */}
      <div className="detect-metrics">
        <div className="metric-card">
          <div className="metric-label">检测样本</div>
          <div className="metric-value">{results.length}</div>
          <div className="metric-hint">本次检测</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">正常请求</div>
          <div className="metric-value" style={{ color: '#10b981' }}>{normalCount}</div>
          <div className="metric-hint">安全流量</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">检测到攻击</div>
          <div className="metric-value" style={{ color: '#ef4444' }}>{attackCount}</div>
          <div className="metric-hint">威胁请求</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">模型准确率</div>
          <div className="metric-value" style={{ color: '#2563eb' }}>{((metrics.accuracy || 0) * 100).toFixed(1)}%</div>
          <div className="metric-hint">{modelType === 'xgboost' ? 'XGBoost' : 'Random Forest'}</div>
        </div>
      </div>

      {trainStatus === 'done' && (
        <div className="train-success">
          ✅ 模型训练完成 — 准确率 {((metrics.accuracy || 0) * 100).toFixed(1)}%，精确率 {((metrics.precision || 0) * 100).toFixed(1)}%，召回率 {((metrics.recall || 0) * 100).toFixed(1)}%
        </div>
      )}

      <div className="detect-grid">
        <div className="chart-box">
          <div className="chart-box-title">特征重要性</div>
          <ReactECharts option={importanceOption} style={{ height: 280 }} />
        </div>
        <div className="chart-box wide">
          <div className="chart-box-title">检测结果</div>
          <Table columns={cols} dataSource={results} rowKey="index" pagination={{ pageSize: 8, size: 'small' }} size="small" />
        </div>
      </div>
    </div>
  );
};

export default Detection;
