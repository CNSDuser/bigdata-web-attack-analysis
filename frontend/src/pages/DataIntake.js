import React, { useState, useEffect, useRef } from 'react';
import { Progress } from 'antd';
import ReactECharts from 'echarts-for-react';
import { uploadAPI, modelAPI } from '../services/api';
import './DataIntake.css';

const DataIntake = () => {
  const [pipeline, setPipeline] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadFileName, setUploadFileName] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    modelAPI.pipelineStatus().then(res => {
      if (res?.data) setPipeline(res.data);
    }).catch(() => {});
    uploadAPI.getTasks().then(res => {
      if (res?.data) setTasks(res.data);
    }).catch(() => {});
  }, []);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    setUploadStatus('uploading');
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('model_type', 'xgboost');

    try {
      await uploadAPI.uploadLog(formData, (ev) => {
        setUploadProgress(Math.round((ev.loaded * 100) / (ev.total || 1)));
      });
      setUploadStatus('done');
      uploadAPI.getTasks().then(res => { if (res?.data) setTasks(res.data); });
      modelAPI.pipelineStatus().then(res => { if (res?.data) setPipeline(res.data); });
    } catch {
      setUploadStatus('error');
    }
    e.target.value = '';
  };

  const handleDeleteTask = async (taskId) => {
    await uploadAPI.deleteTask(taskId);
    setTasks(prev => prev.filter(t => t.id !== taskId));
  };

  const steps = pipeline?.steps || [];
  const riskColors = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
  const riskLabels = { critical: '严重', high: '高危', medium: '中危', low: '低危' };

  const pipelineOption = {
    tooltip: { trigger: 'item', backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#e5e7eb', textStyle: { color: '#1e293b' } },
    series: [{
      type: 'funnel', left: '10%', top: 20, bottom: 20, width: '80%',
      min: 0, max: 100, sort: 'descending', gap: 4,
      label: { show: true, position: 'inside', fontSize: 13, color: '#fff', fontWeight: 600 },
      data: [
        { value: 100, name: '数据采集' },
        { value: 90, name: '日志解析' },
        { value: 82, name: '数据清洗' },
        { value: 75, name: '特征提取' },
        { value: 65, name: '攻击检测' },
        { value: 55, name: '聚合分析' },
        { value: 45, name: '风险评分' },
        { value: 35, name: '报告生成' },
      ],
      itemStyle: {
        borderWidth: 0,
        color: (params) => {
          const colors = ['#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e', '#ef4444'];
          return colors[params.dataIndex] || '#3b82f6';
        }
      },
    }],
  };

  return (
    <div className="intake-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">数据接入中心</h1>
          <p className="dash-sub">管理日志数据源、监控数据处理管线状态</p>
        </div>
      </div>

      {/* 数据源状态 */}
      <div className="intake-stats">
        <div className="intake-stat-card">
          <div className="isc-icon" style={{ background: 'rgba(59,130,246,0.1)', color: '#3b82f6' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
          </div>
          <div>
            <div className="isc-value">{pipeline?.dataset_size_kb || 0} KB</div>
            <div className="isc-label">数据集大小</div>
          </div>
        </div>
        <div className="intake-stat-card">
          <div className="isc-icon" style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </div>
          <div>
            <div className="isc-value">{pipeline?.upload_count || 0}</div>
            <div className="isc-label">已上传文件</div>
          </div>
        </div>
        <div className="intake-stat-card">
          <div className="isc-icon" style={{ background: 'rgba(139,92,246,0.1)', color: '#8b5cf6' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M2 12h20"/></svg>
          </div>
          <div>
            <div className="isc-value">{tasks.length}</div>
            <div className="isc-label">分析任务</div>
          </div>
        </div>
        <div className="intake-stat-card">
          <div className="isc-icon" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </div>
          <div>
            <div className="isc-value">{pipeline?.alert_total || 0}</div>
            <div className="isc-label">告警总数</div>
          </div>
        </div>
      </div>

      <div className="intake-grid">
        {/* 上传区域 */}
        <div className="chart-box">
          <div className="chart-box-title">日志文件上传</div>
          <input type="file" ref={fileInputRef} accept=".log,.txt,.csv" onChange={handleFileUpload} style={{ display: 'none' }} />
          <div className="intake-upload" onClick={() => fileInputRef.current?.click()}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            <div className="intake-upload-title">点击或拖拽上传日志文件</div>
            <div className="intake-upload-hint">支持 Apache / Nginx 访问日志（.log / .txt / .csv），最大 50MB</div>
            {uploadStatus === 'uploading' && (
              <div style={{ width: '80%', marginTop: 12 }}>
                <Progress percent={uploadProgress} size="small" strokeColor="#3b82f6" />
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>正在解析 {uploadFileName}...</div>
              </div>
            )}
            {uploadStatus === 'done' && <div style={{ color: '#10b981', fontSize: 13, marginTop: 8 }}>分析完成 — {uploadFileName}</div>}
            {uploadStatus === 'error' && <div style={{ color: '#ef4444', fontSize: 13, marginTop: 8 }}>分析失败，请检查文件格式</div>}
          </div>
          <div className="intake-sources">
            <div className="intake-source-item">
              <span className="source-dot active" />
              <span>ApacheAccessLabeled 数据集</span>
              <span className="source-status">{pipeline?.dataset_available ? '已加载' : '未加载'}</span>
            </div>
            <div className="intake-source-item">
              <span className="source-dot active" />
              <span>本地日志上传</span>
              <span className="source-status">可用</span>
            </div>
            <div className="intake-source-item">
              <span className="source-dot" />
              <span>Syslog 实时采集</span>
              <span className="source-status disabled">规划中</span>
            </div>
            <div className="intake-source-item">
              <span className="source-dot" />
              <span>Kafka 消息队列</span>
              <span className="source-status disabled">规划中</span>
            </div>
          </div>
        </div>

        {/* 数据处理管线 */}
        <div className="chart-box">
          <div className="chart-box-title">数据处理管线</div>
          <div className="pipeline-steps">
            {steps.map((step, i) => (
              <div key={i} className={`pipeline-step ${step.status}`}>
                <div className="ps-num">{String(i + 1).padStart(2, '0')}</div>
                <div className="ps-info">
                  <div className="ps-name">{step.name}</div>
                  <div className="ps-detail">{step.detail}</div>
                </div>
                <div className={`ps-status-dot ${step.status}`} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 处理流程漏斗 */}
      <div className="chart-box" style={{ marginTop: 20 }}>
        <div className="chart-box-title">数据处理流程</div>
        <ReactECharts option={pipelineOption} style={{ height: 340 }} />
      </div>

      {/* 任务历史 */}
      <div className="chart-box" style={{ marginTop: 20 }}>
        <div className="chart-box-title">分析任务中心</div>
        {tasks.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8', fontSize: 14 }}>暂无分析任务</div>
        ) : (
          <div className="task-table">
            <div className="task-table-header">
              <span style={{ width: 60 }}>ID</span>
              <span style={{ flex: 2 }}>任务名称</span>
              <span style={{ flex: 1 }}>数据来源</span>
              <span style={{ width: 90 }}>模型</span>
              <span style={{ width: 80 }}>样本数</span>
              <span style={{ width: 80 }}>攻击数</span>
              <span style={{ width: 80 }}>风险等级</span>
              <span style={{ flex: 1 }}>创建时间</span>
              <span style={{ width: 60 }}>操作</span>
            </div>
            {tasks.map(task => (
              <div key={task.id} className="task-table-row">
                <span style={{ width: 60, color: '#94a3b8', fontFamily: 'monospace' }}>#{task.id}</span>
                <span style={{ flex: 2, fontWeight: 600, color: '#1e293b' }}>{task.name}</span>
                <span style={{ flex: 1, fontSize: 12, color: '#64748b' }}>{task.source}</span>
                <span style={{ width: 90 }}>
                  <span className="model-tag">{task.model_type}</span>
                </span>
                <span style={{ width: 80, fontFamily: 'monospace' }}>{task.total_samples}</span>
                <span style={{ width: 80, fontFamily: 'monospace', color: '#ef4444' }}>{task.attack_count}</span>
                <span style={{ width: 80 }}>
                  <span className="risk-tag" style={{
                    background: (riskColors[task.risk_level] || '#10b981') + '15',
                    color: riskColors[task.risk_level] || '#10b981'
                  }}>{riskLabels[task.risk_level] || '低危'}</span>
                </span>
                <span style={{ flex: 1, fontSize: 12, color: '#94a3b8' }}>
                  {new Date(task.created_at).toLocaleString('zh-CN')}
                </span>
                <span style={{ width: 60 }}>
                  <button className="task-del-btn" onClick={() => handleDeleteTask(task.id)}>删除</button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DataIntake;
