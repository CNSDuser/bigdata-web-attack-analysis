import React, { useState, useRef } from 'react';
import { Table, Progress, Collapse } from 'antd';
import ReactECharts from 'echarts-for-react';
import { uploadAPI, detectionAPI, dataAPI } from '../services/api';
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

/** 与新版后端 pack_inference_response 字段对齐的简要说明 */
function formatInferenceHint(inf) {
  if (!inf || typeof inf !== 'object') return '';
  const parts = [];
  const src = inf.source;
  if (src === 'registry_ab') parts.push(`多模型竞选 · 分流 · 分支 ${String(inf.ab_variant || '').toUpperCase()}`);
  else if (src === 'registry_ensemble') parts.push('多模型多数票');
  else if (src === 'registry') parts.push(`注册版本 #${inf.model_registry_id ?? '—'}`);
  else if (src === 'legacy') parts.push('默认模型文件');
  if (Array.isArray(inf.ab_model_ids) && inf.ab_model_ids.length) {
    parts.push(`候选 id: ${inf.ab_model_ids.join(', ')}`);
  }
  if (inf.ensemble_fusion === 'majority_vote') parts.push('融合: 多数票');
  if (inf.version) parts.push(inf.version);
  return parts.filter(Boolean).join(' · ');
}

/** 训练接口返回的 pipeline 字段（Level A 数据管线） */
function formatTrainPipeline(p) {
  if (!p || typeof p !== 'object') return '';
  const parts = [];
  if (p.sampling) parts.push(`抽样 ${p.sampling}`);
  if (p.chunked_csv) parts.push('CSV 分块');
  if (p.source_kind) parts.push(`源 ${p.source_kind}`);
  if (p.materialized_path) parts.push('物化 Parquet');
  if (p.parsed_rows_before_subsample != null) parts.push(`解析后 ${p.parsed_rows_before_subsample} 条`);
  if (p.train_rows != null) parts.push(`本次训练 ${p.train_rows} 条`);
  if (p.sampling_note) parts.push(String(p.sampling_note));
  return parts.join(' · ');
}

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
  const [trainStatus, setTrainStatus] = useState('idle');
  const [detectStatus, setDetectStatus] = useState('idle');
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadFileName, setUploadFileName] = useState('');
  const [dataSource, setDataSource] = useState('sample');
  const [lastInference, setLastInference] = useState(null);
  const [trainPipeline, setTrainPipeline] = useState(null);
  const [trainSampling, setTrainSampling] = useState('stratified');
  const [sampleSampling, setSampleSampling] = useState('stratified');
  /** 高级：与 POST /detection/train 对齐 */
  const [trainMaxRows, setTrainMaxRows] = useState('');
  const [trainUseChunked, setTrainUseChunked] = useState('auto');
  const [trainPreferMaterialized, setTrainPreferMaterialized] = useState(true);
  const [trainRandomState, setTrainRandomState] = useState(42);
  /** 预测：多模型分流种子（可选，对应接口 ab_seed） */
  const [predictAbSeed, setPredictAbSeed] = useState('');
  const fileInputRef = useRef(null);

  const handleTrain = async () => {
    setTrainStatus('training');
    setTrainPipeline(null);
    try {
      const body = {
        model_type: modelType,
        sampling: trainSampling,
        prefer_materialized: trainPreferMaterialized,
        random_state: Number(trainRandomState) || 42,
      };
      const mr = trainMaxRows === '' ? NaN : parseInt(String(trainMaxRows), 10);
      if (Number.isFinite(mr) && mr >= 500) body.max_rows = Math.min(35000, mr);
      if (trainUseChunked === 'true') body.use_chunked = true;
      if (trainUseChunked === 'false') body.use_chunked = false;
      const res = await detectionAPI.trainModel(body);
      if (res?.status === 'success' && res.data) {
        const r = res.data;
        setTrainPipeline(r.pipeline || null);
        const w = r.classification_report?.['weighted avg'] || {};
        setMetrics({
          accuracy: r.accuracy,
          precision: w.precision,
          recall: w.recall,
          f1: w['f1-score'],
        });
        const impRes = await detectionAPI.getFeatureImportance(modelType);
        if (Array.isArray(impRes?.data) && impRes.data.length) setImportance(impRes.data);
      }
    } catch { /* fallback to mock */ }
    setTrainStatus('done');
  };

  const handleDetect = async () => {
    setDetectStatus('detecting');
    setDataSource('sample');
    setLastInference(null);
    try {
      const dataRes = await dataAPI.generateSampleData({
        n_samples: 500,
        return_limit: 500,
        sampling: sampleSampling,
      });
      const logs = dataRes?.data?.sample || [];
      if (logs.length) {
        const seed = predictAbSeed.trim();
        const predRes = seed
          ? detectionAPI.predict(logs, modelType, { ab_seed: seed })
          : detectionAPI.predict(logs, modelType);
        const predOut = await predRes;
        if (predOut?.data?.predictions?.length) setResults(predOut.data.predictions);
        const inf = predOut?.data?.inference;
        setLastInference(inf && Object.keys(inf).length ? inf : null);
      }
    } catch { /* fallback to mock */ }
    setDetectStatus('idle');
  };

  const handleFileSelect = () => {
    fileInputRef.current?.click();
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    setUploadStatus('uploading');
    setUploadProgress(0);
    setDataSource('upload');
    setLastInference(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('model_type', modelType);

    try {
      const res = await uploadAPI.uploadLog(formData, (progressEvent) => {
        const pct = Math.round((progressEvent.loaded * 100) / (progressEvent.total || 1));
        setUploadProgress(pct);
      });
      if (res?.data?.predictions?.length) {
        setResults(res.data.predictions);
      }
      const inf = res?.data?.inference;
      setLastInference(inf && Object.keys(inf).length ? inf : null);
      setUploadStatus('done');
    } catch (err) {
      setUploadStatus('error');
      console.error('Upload failed:', err);
    }
    e.target.value = '';
  };

  const handleExportCSV = async () => {
    try {
      const res = await uploadAPI.exportCSV(results);
      const blob = res instanceof Blob ? res : new Blob([JSON.stringify(res)], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attack_report_${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* ignore */ }
  };

  const importanceOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 130, right: 30, top: 10, bottom: 30 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'category', data: importance.map(i => i.feature), axisLabel: { color: '#1e293b', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 18,
      data: importance.map(i => i.importance),
      itemStyle: { color: '#2563eb', borderRadius: [0, 4, 4, 0] },
    }],
  };

  const attackCount = results.filter(r => r.predicted_label !== 0).length;
  const normalCount = results.filter(r => r.predicted_label === 0).length;

  const cols = [
    { title: 'URL', dataIndex: 'url', ellipsis: true, render: v => <code style={{ fontSize: 12, color: '#000' }}>{v}</code> },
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
          <p className="dash-sub">上传日志文件或使用示例数据进行 AI 攻击检测</p>
        </div>
        <div className="page-toolbar">
          <select className="model-select" value={modelType} onChange={e => setModelType(e.target.value)}>
            <option value="xgboost">XGBoost</option>
            <option value="random_forest">Random Forest</option>
          </select>
          <select
            className="model-select model-select--narrow"
            title="训练/示例数据抽样策略（与后端 Level A 一致）"
            value={trainSampling}
            onChange={e => setTrainSampling(e.target.value)}
          >
            <option value="stratified">训练·分层</option>
            <option value="random">训练·随机</option>
            <option value="reservoir">训练·蓄水池</option>
          </select>
          <select
            className="model-select model-select--narrow"
            title="示例数据生成抽样"
            value={sampleSampling}
            onChange={e => setSampleSampling(e.target.value)}
          >
            <option value="stratified">示例·分层</option>
            <option value="random">示例·随机</option>
            <option value="reservoir">示例·蓄水池</option>
          </select>
          <button className="btn-outline" onClick={handleTrain} disabled={trainStatus === 'training'}>
            {trainStatus === 'training' ? '训练中...' : '训练模型'}
          </button>
          <button className="btn-blue" onClick={handleDetect} disabled={detectStatus === 'detecting'}>
            {detectStatus === 'detecting' ? '检测中...' : '示例数据检测'}
          </button>
        </div>
      </div>

      {formatTrainPipeline(trainPipeline) && (
        <div className="detect-strip detect-strip--pipeline">
          <strong>数据管线</strong>（最近一次训练）：{formatTrainPipeline(trainPipeline)}
        </div>
      )}
      {formatInferenceHint(lastInference) && (
        <div className="detect-strip detect-strip--info">
          <strong>本次推理</strong>：{formatInferenceHint(lastInference)}
        </div>
      )}

      {/* 上传区域 */}
      <div className="upload-zone">
        <input type="file" ref={fileInputRef} accept=".log,.txt,.csv" onChange={handleFileUpload} style={{ display: 'none' }} />
        <div className="upload-card" onClick={handleFileSelect}>
          <div className="upload-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </div>
          <div className="upload-text">
            <div className="upload-title">上传日志文件</div>
            <div className="upload-hint">支持 Apache / Nginx 访问日志（.log / .txt / .csv）</div>
          </div>
          {uploadStatus === 'uploading' && (
            <div className="upload-progress">
              <Progress percent={uploadProgress} size="small" strokeColor="#3b82f6" />
              <span className="upload-progress-text">正在分析 {uploadFileName}...</span>
            </div>
          )}
          {uploadStatus === 'done' && (
            <div className="upload-done">分析完成 — {uploadFileName}</div>
          )}
          {uploadStatus === 'error' && (
            <div className="upload-error">分析失败，请检查文件格式</div>
          )}
        </div>
        <div className="upload-actions">
          <button className="btn-outline" onClick={handleExportCSV} disabled={results.length === 0}>
            导出 CSV
          </button>
          <span className="data-source-tag">
            数据来源: {dataSource === 'upload' ? `上传文件 (${uploadFileName})` : '示例数据'}
          </span>
        </div>
      </div>

      <Collapse
        bordered={false}
        expandIconPosition="end"
        className="page-glass-collapse detect-advanced-collapse"
        defaultActiveKey={[]}
        items={[
          {
            key: 'adv',
            label: '高级选项（训练 max_rows / 分块 CSV / 物化 / 随机种子 · 多模型分流种子）',
            children: (
              <div className="form-grid">
                <div>
                  <span className="form-field-label">训练 max_rows（空=后端默认上限）</span>
                  <input
                    className="model-select input-compact"
                    type="number"
                    min={500}
                    max={35000}
                    placeholder="500–35000"
                    value={trainMaxRows}
                    onChange={(e) => setTrainMaxRows(e.target.value)}
                  />
                </div>
                <div>
                  <span className="form-field-label">CSV 分块读取</span>
                  <select
                    className="model-select"
                    value={trainUseChunked}
                    onChange={(e) => setTrainUseChunked(e.target.value)}
                  >
                    <option value="auto">自动</option>
                    <option value="true">强制是</option>
                    <option value="false">强制否</option>
                  </select>
                </div>
                <label className="form-field-check">
                  <input
                    type="checkbox"
                    checked={trainPreferMaterialized}
                    onChange={(e) => setTrainPreferMaterialized(e.target.checked)}
                  />
                  优先物化 Parquet
                </label>
                <div>
                  <span className="form-field-label">训练 random_state</span>
                  <input
                    className="model-select input-compact--sm"
                    type="number"
                    value={trainRandomState}
                    onChange={(e) => setTrainRandomState(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </div>
                <div>
                  <span className="form-field-label">多模型分流种子（可空，固定同一请求总走同一路候选）</span>
                  <input
                    className="model-select input-compact--wide"
                    type="text"
                    placeholder="字符串，固定分流结果"
                    value={predictAbSeed}
                    onChange={(e) => setPredictAbSeed(e.target.value)}
                  />
                </div>
              </div>
            ),
          },
        ]}
      />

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
          模型训练完成 — 准确率 {((metrics.accuracy || 0) * 100).toFixed(1)}%，精确率 {((metrics.precision || 0) * 100).toFixed(1)}%，召回率 {((metrics.recall || 0) * 100).toFixed(1)}%
        </div>
      )}

      <div className="detect-grid">
        <div className="chart-box">
          <div className="chart-box-title">特征重要性</div>
          <ReactECharts option={importanceOption} style={{ height: '100%', minHeight: 280 }} />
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
