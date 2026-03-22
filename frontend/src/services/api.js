import axios from 'axios';

const API_BASE_URL = 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    console.error('API Error:', error);
    return Promise.reject(error);
  }
);

export const dashboardAPI = {
  getOverview: () => api.get('/dashboard/overview'),
  getRealtimeStats: () => api.get('/dashboard/realtime-stats'),
  getCompleteAnalysis: () => api.get('/dashboard/complete-analysis'),
  initSystem: () => api.post('/dashboard/init-system'),
};

export const dataAPI = {
  generateSampleData: (nSamples) =>
    api.post('/data/generate', { n_samples: nSamples }),
  processData: (logs) => api.post('/data/process', { logs }),
  extractFeatures: (logs) => api.post('/data/features', { logs }),
  getStats: (logs) => api.post('/data/stats', { logs }),
};

export const detectionAPI = {
  trainModel: (modelType) => api.post('/detection/train', { model_type: modelType }),
  predict: (logs, modelType) =>
    api.post('/detection/predict', { logs, model_type: modelType }),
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

export default api;
