import React, { useState, useEffect } from 'react';
import { Collapse } from 'antd';
import ReactECharts from 'echarts-for-react';
import { modelAPI, dataAPI } from '../services/api';
import './Models.css';

function formatPipelineInfo(p) {
  if (!p || typeof p !== 'object') return '';
  const parts = [];
  if (p.sampling) parts.push(`抽样:${p.sampling}`);
  if (p.chunked_csv) parts.push('分块CSV');
  if (p.source_kind) parts.push(`源:${p.source_kind}`);
  if (p.materialized_path) parts.push('物化');
  if (p.parsed_rows_before_subsample != null) parts.push(`解析${p.parsed_rows_before_subsample}条`);
  if (p.train_rows != null) parts.push(`取${p.train_rows}条`);
  if (p.sampling_note) parts.push(p.sampling_note);
  return parts.join(' ');
}

function formatMergePipeline(pipe) {
  if (!pipe || typeof pipe !== 'object') return '';
  if (pipe.batch_a && pipe.batch_b) {
    return `批次A ${formatPipelineInfo(pipe.batch_a)} · 批次B ${formatPipelineInfo(pipe.batch_b)}`;
  }
  return formatPipelineInfo(pipe);
}

function triToUseChunked(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  return undefined;
}

const Models = () => {
  const [models, setModels] = useState([]);
  const [features, setFeatures] = useState([]);
  const [importance, setImportance] = useState([]);
  const [trainType, setTrainType] = useState('xgboost');
  const [training, setTraining] = useState(false);
  const [trainResult, setTrainResult] = useState(null);
  const [activeTab, setActiveTab] = useState('models');
  const [benchmarkRows, setBenchmarkRows] = useState(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeResult, setMergeResult] = useState(null);
  /** 规模基准：逗号分隔的各档样本量，留空则用后端默认三档 */
  const [benchmarkRowsInput, setBenchmarkRowsInput] = useState('3000,10000,20000');
  /** 合并重训：两批抽样条数 */
  const [mergePoolA, setMergePoolA] = useState(4000);
  const [mergePoolB, setMergePoolB] = useState(4000);
  const [mergeSeedA, setMergeSeedA] = useState(42);
  const [mergeSeedB, setMergeSeedB] = useState(43);
  /** 第三阶段：多模型竞选（分流 / 多数票） */
  const [abEnabled, setAbEnabled] = useState(false);
  /** 竞选候选 registry id，2～8 个，与后端 model_ids 一致 */
  const [abModelIds, setAbModelIds] = useState(['', '']);
  const [abTrafficB, setAbTrafficB] = useState(0.5);
  const [abStats, setAbStats] = useState([]);
  const [abSaving, setAbSaving] = useState(false);
  const [abMsg, setAbMsg] = useState(null);
  /** split：按请求分流；ensemble：多模型多数票（平票时按平均概率决胜） */
  const [abMode, setAbMode] = useState('split');
  /** Level A：与后端 load_apache_labeled_dataframe 抽样策略一致 */
  const [dataSampling, setDataSampling] = useState('stratified');
  const [materializeLoading, setMaterializeLoading] = useState(false);
  const [materializeMsg, setMaterializeMsg] = useState(null);
  /** 与 /model/train、合并重训 对齐的可选参数 */
  const [trainMaxRows, setTrainMaxRows] = useState('');
  const [advUseChunked, setAdvUseChunked] = useState('auto');
  const [advPreferMaterialized, setAdvPreferMaterialized] = useState(true);
  const [advRandomState, setAdvRandomState] = useState(42);
  const [mergeUseChunked, setMergeUseChunked] = useState('auto');

  useEffect(() => {
    modelAPI.list().then(res => { if (res?.data) setModels(res.data); }).catch(() => {});
    modelAPI.getFeatures().then(res => {
      if (res?.data) {
        setFeatures(res.data.features || []);
        setImportance(res.data.importance || []);
      }
    }).catch(() => {});
  }, []);

  const loadAbPanel = () => {
    modelAPI.getAbConfig().then((res) => {
      const c = res?.data;
      if (c) {
        setAbEnabled(!!c.enabled);
        if (Array.isArray(c.model_ids) && c.model_ids.length >= 2) {
          setAbModelIds(c.model_ids.map((id) => String(id)));
        } else if (c.model_id_a != null && c.model_id_b != null) {
          setAbModelIds([String(c.model_id_a), String(c.model_id_b)]);
        } else {
          setAbModelIds(['', '']);
        }
        setAbTrafficB(typeof c.traffic_to_b === 'number' ? c.traffic_to_b : 0.5);
        setAbMode(c.mode === 'ensemble' ? 'ensemble' : 'split');
      }
    }).catch(() => {});
    modelAPI.getAbStats().then((res) => {
      if (res?.data) setAbStats(res.data);
    }).catch(() => {});
  };

  useEffect(() => {
    if (activeTab === 'ab') loadAbPanel();
  }, [activeTab]);

  const handleSaveAb = async () => {
    const parsed = abModelIds
      .map((s) => parseInt(String(s).trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    const uniq = [...new Set(parsed)];
    if (uniq.length < 2) {
      setAbMsg('至少选择 2 个不同的模型 ID');
      return;
    }
    setAbSaving(true);
    setAbMsg(null);
    try {
      const res = await modelAPI.setAbConfig({
        enabled: abEnabled,
        model_ids: uniq.slice(0, 8),
        model_type: trainType,
        traffic_to_b: abTrafficB,
        mode: abMode,
      });
      if (res?.status === 'success') setAbMsg('已保存');
      else setAbMsg(res?.message || '保存失败');
      loadAbPanel();
    } catch (e) {
      setAbMsg(e?.response?.data?.message || '保存失败');
    }
    setAbSaving(false);
  };

  const handleTrain = async () => {
    setTraining(true);
    setTrainResult(null);
    try {
      const ex = {
        sampling: dataSampling,
        prefer_materialized: advPreferMaterialized,
        random_state: Number(advRandomState) || 42,
      };
      const mr = trainMaxRows === '' ? NaN : parseInt(String(trainMaxRows), 10);
      if (Number.isFinite(mr) && mr >= 500) ex.max_rows = Math.min(35000, mr);
      const uc = triToUseChunked(advUseChunked);
      if (uc !== undefined) ex.use_chunked = uc;
      const res = await modelAPI.train(trainType, null, ex);
      if (res?.data) setTrainResult(res.data);
      modelAPI.list().then(r => { if (r?.data) setModels(r.data); });
      modelAPI.getFeatures().then(r => {
        if (r?.data) {
          setFeatures(r.data.features || []);
          setImportance(r.data.importance || []);
        }
      });
    } catch { setTrainResult({ error: true }); }
    setTraining(false);
  };

  const handleActivate = async (id) => {
    await modelAPI.activate(id);
    modelAPI.list().then(r => { if (r?.data) setModels(r.data); });
  };

  const parseMaxRowsList = (str) => {
    if (!str || !String(str).trim()) return null;
    const parts = String(str)
      .split(/[,，\s]+/)
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n) && n >= 500);
    return parts.length ? parts.slice(0, 8) : null;
  };

  const handleBenchmarkScale = async () => {
    setBenchmarkLoading(true);
    setBenchmarkRows(null);
    try {
      const maxRowsList = parseMaxRowsList(benchmarkRowsInput);
      const payload = { model_type: trainType, sampling: dataSampling };
      if (maxRowsList && maxRowsList.length) payload.max_rows_list = maxRowsList;
      const res = await modelAPI.benchmarkScale(payload);
      if (res?.status === 'success' && res?.data?.runs) setBenchmarkRows(res.data.runs);
      else setBenchmarkRows([]);
    } catch {
      setBenchmarkRows([]);
    }
    setBenchmarkLoading(false);
  };

  const handlePseudoIncremental = async () => {
    setMergeLoading(true);
    setMergeResult(null);
    try {
      const mergeBody = {
        model_type: trainType,
        pool_a: Math.max(200, Number(mergePoolA) || 4000),
        pool_b: Math.max(200, Number(mergePoolB) || 4000),
        seed_a: Number.isFinite(Number(mergeSeedA)) ? Number(mergeSeedA) : 42,
        seed_b: Number.isFinite(Number(mergeSeedB)) ? Number(mergeSeedB) : 43,
        sampling: dataSampling,
        prefer_materialized: advPreferMaterialized,
      };
      const muc = triToUseChunked(mergeUseChunked);
      if (muc !== undefined) mergeBody.use_chunked = muc;
      const res = await modelAPI.trainMergedSamples(mergeBody);
      if (res?.status === 'success' && res?.data) {
        setMergeResult(res.data);
        modelAPI.list().then(r => { if (r?.data) setModels(r.data); });
      } else {
        setMergeResult({ error: true });
      }
    } catch {
      setMergeResult({ error: true });
    }
    setMergeLoading(false);
  };

  const handleMaterializeApache = async (force) => {
    setMaterializeLoading(true);
    setMaterializeMsg(null);
    try {
      const res = await dataAPI.materializeApache(force);
      if (res?.status === 'success' && res.data) {
        const d = res.data;
        if (d.status === 'skipped') setMaterializeMsg(d.message || '已跳过（物化文件仍较新）');
        else setMaterializeMsg(`已物化 ${d.rows ?? '—'} 条 · ${d.duration_ms != null ? `${d.duration_ms}ms` : ''}`);
      } else {
        setMaterializeMsg(res?.message || '失败');
      }
    } catch (e) {
      setMaterializeMsg(e?.response?.data?.message || e?.message || '请求失败');
    }
    setMaterializeLoading(false);
  };

  const importanceOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'none' }, backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    grid: { left: 160, right: 30, top: 10, bottom: 30 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f0f0' } }, axisLabel: { color: '#64748b', fontSize: 11 } },
    yAxis: { type: 'category', data: importance.map(i => i.feature), axisLabel: { color: '#1e293b', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 18,
      data: importance.map(i => i.importance),
      itemStyle: { color: '#6366f1', borderRadius: [0, 4, 4, 0] },
    }],
  };

  const featureRadarOption = features.length > 0 ? {
    tooltip: { backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    radar: {
      indicator: features.slice(0, 8).map(f => ({ name: f.description || f.name, max: Math.max(f.max, 1) })),
      radius: '65%',
      axisName: { color: '#64748b', fontSize: 11 },
      splitArea: { areaStyle: { color: ['rgba(59,130,246,0.02)', 'rgba(59,130,246,0.04)'] } },
    },
    series: [{
      type: 'radar',
      data: [
        { value: features.slice(0, 8).map(f => f.mean), name: '均值', lineStyle: { color: '#3b82f6' }, areaStyle: { color: 'rgba(59,130,246,0.15)' } },
      ],
    }],
  } : {};

  return (
    <div className="models-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">模型管理中心</h1>
          <p className="dash-sub">管理机器学习模型版本、训练记录与特征工程</p>
        </div>
        <div className="page-toolbar">
          <select className="model-select" value={trainType} onChange={e => setTrainType(e.target.value)}>
            <option value="xgboost">XGBoost</option>
            <option value="random_forest">Random Forest</option>
          </select>
          <select
            className="model-select model-select--wide"
            value={dataSampling}
            onChange={(e) => setDataSampling(e.target.value)}
            title="Apache 训练数据抽样策略"
          >
            <option value="stratified">分层抽样</option>
            <option value="random">随机抽样</option>
            <option value="reservoir">蓄水池（大 CSV）</option>
          </select>
          <button className="btn-blue" onClick={handleTrain} disabled={training}>
            {training ? '训练中...' : '训练新版本'}
          </button>
        </div>
      </div>

      <Collapse
        bordered={false}
        expandIconPosition="end"
        className="page-glass-collapse models-advanced-collapse"
        defaultActiveKey={[]}
        items={[
          {
            key: 'adv',
            label: '高级：max_rows · CSV 分块 · 物化 · random_state · 合并重训分块',
            children: (
              <div className="form-grid">
                <div>
                  <span className="form-field-label">训练 max_rows</span>
                  <input
                    className="model-select input-compact"
                    type="number"
                    min={500}
                    max={35000}
                    placeholder="空=默认上限"
                    value={trainMaxRows}
                    onChange={(e) => setTrainMaxRows(e.target.value)}
                  />
                </div>
                <div>
                  <span className="form-field-label">训练 CSV 分块</span>
                  <select
                    className="model-select"
                    value={advUseChunked}
                    onChange={(e) => setAdvUseChunked(e.target.value)}
                  >
                    <option value="auto">自动</option>
                    <option value="true">强制</option>
                    <option value="false">关闭</option>
                  </select>
                </div>
                <label className="form-field-check">
                  <input
                    type="checkbox"
                    checked={advPreferMaterialized}
                    onChange={(e) => setAdvPreferMaterialized(e.target.checked)}
                  />
                  优先物化
                </label>
                <div>
                  <span className="form-field-label">random_state</span>
                  <input
                    className="model-select input-compact--sm"
                    type="number"
                    value={advRandomState}
                    onChange={(e) => setAdvRandomState(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </div>
                <div>
                  <span className="form-field-label">合并重训 CSV 分块</span>
                  <select
                    className="model-select"
                    value={mergeUseChunked}
                    onChange={(e) => setMergeUseChunked(e.target.value)}
                  >
                    <option value="auto">自动</option>
                    <option value="true">强制</option>
                    <option value="false">关闭</option>
                  </select>
                </div>
              </div>
            ),
          },
        ]}
      />

      {trainResult && !trainResult.error && (
        <div className="train-banner">
          模型 {trainResult.version} 训练完成 — 准确率 {(trainResult.accuracy * 100).toFixed(1)}%，
          耗时 {(trainResult.duration_ms / 1000).toFixed(1)}s，
          训练样本 {trainResult.train_samples} 条
          {trainResult.pipeline && (
            <div className="train-banner-pipeline">
              数据管线：{formatPipelineInfo(trainResult.pipeline)}
            </div>
          )}
        </div>
      )}

      {/* Tab */}
      <div className="model-tabs">
        {[
          { key: 'models', label: '模型版本' },
          { key: 'features', label: '特征工程' },
          { key: 'compare', label: '模型对比' },
          { key: 'scale', label: '规模与伪增量' },
          { key: 'ab', label: '多模型竞选' },
        ].map(tab => (
          <span key={tab.key} className={`model-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}>{tab.label}</span>
        ))}
      </div>

      {activeTab === 'models' && (
        <div className="model-list">
          {models.length === 0 ? (
            <div className="model-empty">暂无模型记录，请先训练模型</div>
          ) : models.map(m => (
            <div key={m.id} className={`model-card ${m.is_active ? 'active' : ''}`}>
              <div className="mc-header">
                <div className="mc-type">{m.model_type}</div>
                <div className="mc-version">{m.version}</div>
                {m.is_active ? (
                  <span className="mc-active-badge">当前使用</span>
                ) : (
                  <button className="mc-activate-btn" onClick={() => handleActivate(m.id)}>切换</button>
                )}
              </div>
              <div className="mc-metrics">
                <div className="mc-metric">
                  <div className="mc-metric-val">{(m.accuracy * 100).toFixed(1)}%</div>
                  <div className="mc-metric-label">准确率</div>
                </div>
                <div className="mc-metric">
                  <div className="mc-metric-val">{(m.precision_score * 100).toFixed(1)}%</div>
                  <div className="mc-metric-label">精确率</div>
                </div>
                <div className="mc-metric">
                  <div className="mc-metric-val">{(m.recall_score * 100).toFixed(1)}%</div>
                  <div className="mc-metric-label">召回率</div>
                </div>
                <div className="mc-metric">
                  <div className="mc-metric-val">{(m.f1_score * 100).toFixed(1)}%</div>
                  <div className="mc-metric-label">F1 分数</div>
                </div>
              </div>
              <div className="mc-footer">
                <span>训练样本: {m.train_samples}</span>
                <span>特征数: {m.feature_count}</span>
                <span>耗时: {(m.train_duration_ms / 1000).toFixed(1)}s</span>
                <span>{new Date(m.created_at).toLocaleString('zh-CN')}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'features' && (
        <div className="feature-section">
          <div className="feature-grid">
            <div className="chart-box">
              <div className="chart-box-title">特征重要性排序</div>
              {importance.length > 0 ? (
                <ReactECharts option={importanceOption} style={{ height: 320 }} />
              ) : (
                <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>请先训练模型</div>
              )}
            </div>
            <div className="chart-box">
              <div className="chart-box-title">特征分布雷达图</div>
              {features.length > 0 ? (
                <ReactECharts option={featureRadarOption} style={{ height: 320 }} />
              ) : (
                <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>加载中...</div>
              )}
            </div>
          </div>
          <div className="chart-box" style={{ marginTop: 20 }}>
            <div className="chart-box-title">特征工程详情（{features.length} 维特征向量）</div>
            <div className="feature-table">
              <div className="ft-header">
                <span style={{ flex: 1 }}>特征名</span>
                <span style={{ flex: 2 }}>描述</span>
                <span style={{ width: 80 }}>均值</span>
                <span style={{ width: 80 }}>标准差</span>
                <span style={{ width: 80 }}>最小值</span>
                <span style={{ width: 80 }}>最大值</span>
              </div>
              {features.map((f, i) => (
                <div key={i} className="ft-row">
                  <span style={{ flex: 1 }}><code>{f.name}</code></span>
                  <span style={{ flex: 2, color: '#64748b' }}>{f.description}</span>
                  <span style={{ width: 80, fontFamily: 'monospace' }}>{f.mean}</span>
                  <span style={{ width: 80, fontFamily: 'monospace' }}>{f.std}</span>
                  <span style={{ width: 80, fontFamily: 'monospace' }}>{f.min}</span>
                  <span style={{ width: 80, fontFamily: 'monospace' }}>{f.max}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'scale' && (
        <div className="compare-section" style={{ padding: '0 4px' }}>
          <div style={{ marginBottom: 24, padding: 16, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: 15, color: '#1e293b', marginBottom: 8 }}>物化解析数据（Level A）</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              将 ApacheAccessLabeled 解析为列存 Parquet，后续训练可优先读物化文件再内存抽样，减少重复解析大 CSV。首次或更新数据后可执行。
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <button className="btn-outline" onClick={() => handleMaterializeApache(false)} disabled={materializeLoading}>
                {materializeLoading ? '物化中…' : '生成/更新物化'}
              </button>
              <button className="btn-outline" onClick={() => handleMaterializeApache(true)} disabled={materializeLoading}>
                强制重建
              </button>
            </div>
            {materializeMsg && (
              <div style={{ marginTop: 10, fontSize: 13, color: '#059669' }}>{materializeMsg}</div>
            )}
          </div>
          <div style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 15, color: '#1e293b', marginBottom: 8 }}>数据规模基准（多档样本量）</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              在内存中依次训练，不写入磁盘，用于论文/报告中的「训练样本量—准确率—耗时」曲线。耗时与机器性能相关。
            </p>
            <div style={{ marginBottom: 12, maxWidth: 520 }}>
              <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>各档样本量（英文逗号分隔，最多 8 档，每档 ≥500；留空则使用后端默认三档）</label>
              <input
                type="text"
                className="model-select"
                style={{ width: '100%', maxWidth: 480, padding: '8px 10px', fontSize: 13 }}
                value={benchmarkRowsInput}
                onChange={(e) => setBenchmarkRowsInput(e.target.value)}
                placeholder="例如 3000,10000,20000"
              />
            </div>
            <button className="btn-blue" onClick={handleBenchmarkScale} disabled={benchmarkLoading}>
              {benchmarkLoading ? '运行中（可能数分钟）…' : '运行规模基准'}
            </button>
            {benchmarkRows && benchmarkRows.length > 0 && (
              <div className="compare-table" style={{ marginTop: 16 }}>
                <div className="ct-header">
                  <span style={{ width: 100 }}>样本量</span>
                  <span style={{ flex: 1 }}>准确率</span>
                  <span style={{ flex: 1 }}>耗时(s)</span>
                  <span style={{ flex: 1 }}>加权F1</span>
                </div>
                {benchmarkRows.map((row, i) => (
                  <div key={i} className="ct-row">
                    <span style={{ width: 100 }}>{row.train_samples}</span>
                    <span style={{ flex: 1 }}>{(row.accuracy * 100).toFixed(2)}%</span>
                    <span style={{ flex: 1 }}>{(row.duration_ms / 1000).toFixed(2)}</span>
                    <span style={{ flex: 1 }}>{row.f1_weighted != null ? row.f1_weighted.toFixed(4) : '—'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 20 }}>
            <h3 style={{ fontSize: 15, color: '#1e293b', marginBottom: 8 }}>伪增量训练（合并两批抽样后全量重训）</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              从数据集中独立抽取两批样本并合并去重，再训练并注册为新版本——模拟「新标注数据到达后与历史合并再训练」，非在线增量梯度。
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>第一批 pool_a</label>
                <input
                  type="number"
                  min={200}
                  className="model-select"
                  style={{ width: 120, padding: '8px 10px', fontSize: 13 }}
                  value={mergePoolA}
                  onChange={(e) => setMergePoolA(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>第二批 pool_b</label>
                <input
                  type="number"
                  min={200}
                  className="model-select"
                  style={{ width: 120, padding: '8px 10px', fontSize: 13 }}
                  value={mergePoolB}
                  onChange={(e) => setMergePoolB(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>种子 A</label>
                <input
                  type="number"
                  className="model-select"
                  style={{ width: 100, padding: '8px 10px', fontSize: 13 }}
                  value={mergeSeedA}
                  onChange={(e) => setMergeSeedA(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>种子 B</label>
                <input
                  type="number"
                  className="model-select"
                  style={{ width: 100, padding: '8px 10px', fontSize: 13 }}
                  value={mergeSeedB}
                  onChange={(e) => setMergeSeedB(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
            </div>
            <button className="btn-outline" onClick={handlePseudoIncremental} disabled={mergeLoading}>
              {mergeLoading ? '训练中…' : '执行合并重训并注册'}
            </button>
            {mergeResult && !mergeResult.error && (
              <div style={{ marginTop: 12, fontSize: 13, color: '#059669' }}>
                已注册 {mergeResult.version}，合并后有效样本 {mergeResult.merged_samples}，准确率 {(mergeResult.accuracy * 100).toFixed(2)}%
                {mergeResult.pipeline && (
                  <div style={{ marginTop: 8, fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
                    数据管线：{formatMergePipeline(mergeResult.pipeline)}
                  </div>
                )}
              </div>
            )}
            {mergeResult?.error && <div style={{ marginTop: 12, color: '#ef4444' }}>请求失败，请确认已加载 ApacheAccessLabeled 数据集</div>}
          </div>
        </div>
      )}

      {activeTab === 'ab' && (() => {
        const abUniq = [...new Set(
          abModelIds
            .map((s) => parseInt(String(s).trim(), 10))
            .filter((n) => Number.isFinite(n) && n > 0)
        )];
        const showTrafficSlider = abMode === 'split' && abUniq.length === 2;
        const multiSplit = abMode === 'split' && abUniq.length > 2;
        return (
        <div className="compare-section" style={{ padding: '0 4px' }}>
          <h3 style={{ fontSize: 15, color: '#1e293b', marginBottom: 8 }}>多模型竞选</h3>
          <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16, maxWidth: 760 }}>
            指定同一算法类型下的多个注册版本（2～8 个）。<strong>分流对比</strong>：每条请求只加载其中一个模型；
            恰好两个候选时，可用滑块调节 B 所占比例（与旧版一致）；三个及以上时在候选间<strong>均分</strong>流量。
            <strong>群体决策</strong>：各模型先投出预测类别，再按 <strong>多数票</strong> 定案；票数相同时用各类别上的平均概率在平局类中择优。返回的置信度为「票数占比」。接口字段 <code style={{ fontSize: 12 }}>model_ids</code> 可扩展权重等策略。与「当前激活」独立。
          </p>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>策略</label>
            <select
              className="model-select"
              style={{ minWidth: 320, padding: '8px 10px' }}
              value={abMode}
              onChange={(e) => setAbMode(e.target.value)}
            >
              <option value="split">分流对比（每次请求选一个模型）</option>
              <option value="ensemble">群体决策（多模型多数票）</option>
            </select>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={abEnabled} onChange={(e) => setAbEnabled(e.target.checked)} />
              启用多模型竞选
            </label>
          </div>
          <div style={{ marginBottom: 8, fontSize: 12, color: '#64748b' }}>候选模型（顺序保留；保存时自动去重）</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            {abModelIds.map((val, i) => (
              <div key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 72, fontSize: 12, color: '#64748b' }}>候选 {i + 1}</span>
                <select
                  className="model-select"
                  style={{ minWidth: 220, padding: '8px 10px' }}
                  value={val}
                  onChange={(e) => {
                    const next = [...abModelIds];
                    next[i] = e.target.value;
                    setAbModelIds(next);
                  }}
                >
                  <option value="">选择版本…</option>
                  {models.filter((m) => m.model_type === trainType).map((m) => (
                    <option key={m.id} value={m.id}>{m.version} · id={m.id} · {(m.accuracy * 100).toFixed(1)}%</option>
                  ))}
                </select>
                {abModelIds.length > 2 && (
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    onClick={() => setAbModelIds(abModelIds.filter((_, j) => j !== i))}
                  >
                    移除此候选
                  </button>
                )}
              </div>
            ))}
            <div>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: '6px 12px', fontSize: 13 }}
                disabled={abModelIds.length >= 8}
                onClick={() => abModelIds.length < 8 && setAbModelIds([...abModelIds, ''])}
              >
                添加候选（最多 8 个）
              </button>
            </div>
          </div>
          <div style={{ minWidth: 220, marginBottom: 16, opacity: abMode === 'ensemble' ? 0.45 : 1 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              {showTrafficSlider
                ? `流向「候选 2」的比例：${(abTrafficB * 100).toFixed(0)}%（仅两候选时有效）`
                : multiSplit
                  ? '分流：3 个及以上候选时在各路间均分（与哈希 seed 结合）'
                  : abMode === 'ensemble'
                    ? '群体决策不使用分流比例'
                    : '请选择至少 2 个有效候选以配置分流'}
            </label>
            <input
              type="range"
              min={0}
              max={100}
              disabled={abMode === 'ensemble' || !showTrafficSlider}
              value={Math.round(abTrafficB * 100)}
              onChange={(e) => setAbTrafficB(Number(e.target.value) / 100)}
            />
          </div>
          <button className="btn-blue" onClick={handleSaveAb} disabled={abSaving}>
            {abSaving ? '保存中…' : '保存配置'}
          </button>
          {abMsg && (
            <div style={{ marginTop: 10, fontSize: 13, color: abMsg.includes('失败') ? '#ef4444' : '#059669' }}>{abMsg}</div>
          )}
          <div style={{ borderTop: '1px solid #e5e7eb', marginTop: 24, paddingTop: 16 }}>
            <h4 style={{ fontSize: 14, color: '#1e293b', marginBottom: 8 }}>告警误报统计（按分支）</h4>
            {abStats.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>暂无带竞选分支标记的告警，或尚未在告警中心标注误报。</p>
            ) : (
              <div className="compare-table">
                <div className="ct-header">
                  <span style={{ width: 80 }}>分支</span>
                  <span style={{ flex: 1 }}>告警数</span>
                  <span style={{ flex: 1 }}>标为误报</span>
                  <span style={{ flex: 1 }}>标为真实攻击</span>
                </div>
                {abStats.map((row) => (
                  <div key={row.ab_variant} className="ct-row">
                    <span style={{ width: 80, fontFamily: 'monospace' }}>{String(row.ab_variant).toUpperCase()}</span>
                    <span style={{ flex: 1 }}>{row.total ?? 0}</span>
                    <span style={{ flex: 1 }}>{row.false_positives ?? 0}</span>
                    <span style={{ flex: 1 }}>{row.confirmed_attack ?? 0}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {activeTab === 'compare' && (
        <div className="compare-section">
          {models.length < 2 ? (
            <div className="model-empty">至少需要两个模型版本才能对比</div>
          ) : (
            <div className="compare-table">
              <div className="ct-header">
                <span style={{ width: 120 }}>指标</span>
                {models.slice(0, 4).map(m => (
                  <span key={m.id} style={{ flex: 1, textAlign: 'center' }}>
                    {m.model_type} {m.version}
                    {m.is_active && <span className="mc-active-badge" style={{ marginLeft: 6 }}>当前</span>}
                  </span>
                ))}
              </div>
              {['accuracy', 'precision_score', 'recall_score', 'f1_score', 'train_samples', 'train_duration_ms'].map(key => (
                <div key={key} className="ct-row">
                  <span style={{ width: 120, fontWeight: 600, color: '#475569' }}>
                    {key === 'accuracy' ? '准确率' : key === 'precision_score' ? '精确率' :
                     key === 'recall_score' ? '召回率' : key === 'f1_score' ? 'F1 分数' :
                     key === 'train_samples' ? '训练样本' : '训练耗时'}
                  </span>
                  {models.slice(0, 4).map(m => (
                    <span key={m.id} style={{ flex: 1, textAlign: 'center', fontFamily: 'monospace' }}>
                      {key.includes('score') || key === 'accuracy'
                        ? (m[key] * 100).toFixed(1) + '%'
                        : key === 'train_duration_ms'
                        ? (m[key] / 1000).toFixed(1) + 's'
                        : m[key]}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Models;
