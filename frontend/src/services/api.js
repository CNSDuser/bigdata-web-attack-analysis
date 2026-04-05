import axios from 'axios';
import { API_BASE } from '../config';

const API_BASE_URL = API_BASE;

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const url = error.config?.url || '';
    // 登录/注册失败返回 401/409 时，不应清空已有会话，也不应整页重定向
    const isAuthLoginOrRegister =
      url.includes('/auth/login') || url.includes('/auth/register');
    if (error.response?.status === 401 && !isAuthLoginOrRegister) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/') {
        window.location.href = '/';
      }
    }
    console.error('API Error:', error);
    return Promise.reject(error);
  }
);

export const dashboardAPI = {
  getOverview: () => api.get('/dashboard/overview'),
  getRealtimeStats: () => api.get('/dashboard/realtime-stats'),
  getCompleteAnalysis: () => api.get('/dashboard/complete-analysis'),
  /** 可选 body：sampling、prefer_materialized、use_chunked、random_state（训练较久） */
  initSystem: (body) =>
    api.post('/dashboard/init-system', body || {}, { timeout: 300000 }),
};

export const dataAPI = {
  /** n_samples 数字，或完整 body：{ n_samples, return_limit, random_seed, sampling } */
  generateSampleData: (nSamplesOrBody) => {
    const body =
      typeof nSamplesOrBody === 'object' && nSamplesOrBody !== null && !Array.isArray(nSamplesOrBody)
        ? nSamplesOrBody
        : { n_samples: nSamplesOrBody ?? 500 };
    return api.post('/data/generate', body);
  },
  /** 分块解析 Apache 数据写入物化 Parquet（Level A），可能耗时数分钟 */
  materializeApache: (force = false) =>
    api.post('/data/materialize-apache', { force: !!force }, { timeout: 600000 }),
  processData: (logs) => api.post('/data/process', { logs }),
  extractFeatures: (logs) => api.post('/data/features', { logs }),
  getStats: (logs) => api.post('/data/stats', { logs }),
};

export const detectionAPI = {
  /** 字符串视为仅 model_type；对象可含 sampling、prefer_materialized、use_chunked、random_state、max_rows */
  trainModel: (payload) =>
    api.post(
      '/detection/train',
      typeof payload === 'string' ? { model_type: payload } : payload,
      { timeout: 300000 }
    ),
  /**
   * 预测：logs + modelType；多模型分流时可传 ab_seed（请求分流种子）
   */
  predict: (logsOrBody, modelType, extra) => {
    if (
      logsOrBody &&
      typeof logsOrBody === 'object' &&
      !Array.isArray(logsOrBody) &&
      Array.isArray(logsOrBody.logs)
    ) {
      return api.post('/detection/predict', logsOrBody);
    }
    return api.post('/detection/predict', {
      logs: logsOrBody,
      model_type: modelType,
      ...(extra && typeof extra === 'object' ? extra : {}),
    });
  },
  detectAnomaly: (logs) => api.post('/detection/anomaly', { logs }),
  getFeatureImportance: (modelType) =>
    api.get('/detection/feature-importance', { params: { model_type: modelType } }),
  getModelInfo: () => api.get('/detection/model-info'),
};

export const analysisAPI = {
  assessRisk: (attackData) => api.post('/analysis/risk-assessment', { attack_data: attackData }),
  assessIPRisk: (ip, attacks) => api.post('/analysis/ip-risk', { ip, attacks }),
  getTopAttackers: (attacks, topN) =>
    api.post('/analysis/top-attackers', { attacks, top_n: topN }),
  generateSecurityReport: (attacks) =>
    api.post('/analysis/security-report', { attacks }),
  analyzeAttackTrend: (attacks, timeRange) =>
    api.post('/analysis/attack-trend', { attacks, time_range: timeRange }),
  analyzeAttackDistribution: (attacks) =>
    api.post('/analysis/attack-distribution', { attacks }),
  analyzeAttackSource: (attacks) =>
    api.post('/analysis/attack-source', { attacks }),
  analyzeGeographicDistribution: (attacks) =>
    api.post('/analysis/geographic-distribution', { attacks }),
  analyzeTimePattern: (attacks) =>
    api.post('/analysis/time-pattern', { attacks }),
  generateSituationReport: (attacks, totalRequests) =>
    api.post('/analysis/situation-report', { attacks, total_requests: totalRequests }),
};

export const authAPI = {
  register: (username, password) => api.post('/auth/register', { username, password }),
  login: (username, password) => api.post('/auth/login', { username, password }),
  logout: () => api.post('/auth/logout'),
  getMe: () => api.get('/auth/me'),
  changePassword: (oldPassword, newPassword) =>
    api.post('/auth/change-password', { old_password: oldPassword, new_password: newPassword }),
};

export const uploadAPI = {
  uploadLog: (formData, onProgress) =>
    api.post('/upload/upload-log', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 300000,
      onUploadProgress: onProgress,
    }),
  getTasks: () => api.get('/upload/tasks'),
  getTaskDetail: (taskId) => api.get(`/upload/tasks/${taskId}`),
  deleteTask: (taskId) => api.delete(`/upload/tasks/${taskId}`),
  exportCSV: (predictions) =>
    api.post('/upload/export/csv', { predictions }, { responseType: 'blob' }),
  exportJSON: (predictions, report) =>
    api.post('/upload/export/json', { predictions, report }, { responseType: 'blob' }),
  exportIPList: (ipList) =>
    api.post('/upload/export/ip-list', { ip_list: ipList }, { responseType: 'blob' }),
};

export const modelAPI = {
  list: (modelType) => api.get('/model/list', { params: { model_type: modelType } }),
  getActive: (modelType) => api.get('/model/active', { params: { model_type: modelType } }),
  activate: (modelId) => api.put(`/model/activate/${modelId}`),
  train: (modelType, maxRows, extra) => {
    const body =
      typeof modelType === 'object' && modelType !== null && !Array.isArray(modelType)
        ? { ...modelType }
        : { model_type: modelType, ...(extra || {}) };
    if (maxRows != null && maxRows !== '' && body.max_rows === undefined) body.max_rows = maxRows;
    return api.post('/model/train', body, { timeout: 300000 });
  },
  /** 第二阶段：多档样本量基准（仅内存，不写模型文件） */
  benchmarkScale: (body) =>
    api.post('/model/benchmark-scale', body || {}, { timeout: 600000 }),
  /** 第二阶段：两批抽样合并去重后重训并注册 */
  trainMergedSamples: (body) =>
    api.post('/model/train-merged-samples', body || {}, { timeout: 300000 }),
  getFeatures: () => api.get('/model/features'),
  ipProfile: (ip) => api.post('/model/ip-profile', { ip }),
  pipelineStatus: () => api.get('/model/pipeline-status'),
  /** 第三阶段：多模型竞选配置与按分支误报统计 */
  getAbConfig: () => api.get('/model/ab-config'),
  setAbConfig: (body) => api.post('/model/ab-config', body || {}),
  getAbStats: () => api.get('/model/ab-stats'),
};

export const alertAPI = {
  getAlerts: (params) => api.get('/alert/list', { params }),
  getCounts: () => api.get('/alert/counts'),
  updateStatus: (alertId, status) => api.put(`/alert/${alertId}/status`, { status }),
  batchStatus: (ids, status) => api.put('/alert/batch-status', { ids, status }),
  markAllRead: () => api.put('/alert/mark-all-read'),
  setFeedback: (alertId, falsePositive) =>
    api.put(`/alert/${alertId}/feedback`, { false_positive: falsePositive }),
};

export const scanAPI = {
  checkup: () => api.post('/scan/checkup', {}, { timeout: 60000 }),
  scan: (scanType, path) => api.post('/scan/scan', { scan_type: scanType, path }, { timeout: 120000 }),
  collectorReport: (events) => api.post('/scan/collector-report', { events }),
  getQuarantine: (params) => api.get('/scan/quarantine', { params }),
  getQuarantineCounts: () => api.get('/scan/quarantine/counts'),
  updateQuarantineStatus: (id, status) => api.put(`/scan/quarantine/${id}/status`, { status }),
  batchQuarantineStatus: (ids, status) => api.put('/scan/quarantine/batch-status', { ids, status }),
};

export default api;
