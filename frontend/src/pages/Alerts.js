import React, { useState, useEffect, useCallback } from 'react';
import { alertAPI } from '../services/api';
import './Alerts.css';

const levelColors = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const levelLabels = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const statusLabels = { unread: '未读', read: '已读', confirmed: '已确认', ignored: '已忽略' };

const Alerts = () => {
  const [alerts, setAlerts] = useState([]);
  const [counts, setCounts] = useState({ total: 0, unread: 0, by_level: {} });
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState({ status: null, level: null });
  const [selectedIds, setSelectedIds] = useState([]);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params = { limit: 100 };
      if (filter.status) params.status = filter.status;
      if (filter.level) params.level = filter.level;
      const res = await alertAPI.getAlerts(params);
      if (res?.data) setAlerts(res.data);
    } catch { /* ignore */ }
    setLoading(false);
  }, [filter]);

  const fetchCounts = useCallback(async () => {
    try {
      const res = await alertAPI.getCounts();
      if (res?.data) setCounts(res.data);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchAlerts(); fetchCounts(); }, [fetchAlerts, fetchCounts]);

  const handleStatusChange = async (id, newStatus) => {
    await alertAPI.updateStatus(id, newStatus);
    fetchAlerts();
    fetchCounts();
  };

  const handleBatchRead = async () => {
    if (selectedIds.length === 0) return;
    await alertAPI.batchStatus(selectedIds, 'read');
    setSelectedIds([]);
    fetchAlerts();
    fetchCounts();
  };

  const handleMarkAllRead = async () => {
    await alertAPI.markAllRead();
    fetchAlerts();
    fetchCounts();
  };

  const handleFeedback = async (id, falsePositive) => {
    try {
      await alertAPI.setFeedback(id, falsePositive);
      fetchAlerts();
      fetchCounts();
    } catch { /* ignore */ }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === alerts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(alerts.map(a => a.id));
    }
  };

  return (
    <div className="alerts-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">告警中心</h1>
          <p className="dash-sub">
            共 {counts.total} 条告警，{counts.unread} 条未读
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn-outline" onClick={handleMarkAllRead}>全部标记已读</button>
          <button className="btn-outline" onClick={handleBatchRead} disabled={selectedIds.length === 0}>
            标记选中已读 ({selectedIds.length})
          </button>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="alert-stat-cards">
        {['critical', 'high', 'medium', 'low'].map(level => (
          <div
            key={level}
            className={`alert-stat-card ${filter.level === level ? 'active' : ''}`}
            onClick={() => setFilter(prev => ({ ...prev, level: prev.level === level ? null : level }))}
          >
            <div className="asc-dot" style={{ background: levelColors[level] }} />
            <div className="asc-label">{levelLabels[level]}</div>
            <div className="asc-count" style={{ color: levelColors[level] }}>
              {counts.by_level?.[level] || 0}
            </div>
          </div>
        ))}
      </div>

      {/* 筛选栏 */}
      <div className="alert-filters">
        <div className="filter-tabs">
          {[null, 'unread', 'read', 'confirmed', 'ignored'].map(s => (
            <span
              key={s || 'all'}
              className={`filter-tab ${filter.status === s ? 'active' : ''}`}
              onClick={() => setFilter(prev => ({ ...prev, status: s }))}
            >
              {s ? statusLabels[s] : '全部'}
            </span>
          ))}
        </div>
      </div>

      {/* 告警列表 */}
      <div className="alert-list-container">
        {alerts.length === 0 ? (
          <div className="alert-empty">
            {loading ? '加载中...' : '暂无告警记录'}
          </div>
        ) : (
          <>
            <div className="alert-list-header">
              <label className="alert-checkbox-label">
                <input
                  type="checkbox"
                  checked={selectedIds.length === alerts.length && alerts.length > 0}
                  onChange={toggleSelectAll}
                />
                全选
              </label>
            </div>
            <div className="alert-list">
              {alerts.map(alert => (
                <div
                  key={alert.id}
                  className={`alert-item ${alert.status === 'unread' ? 'unread' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(alert.id)}
                    onChange={() => toggleSelect(alert.id)}
                    className="alert-check"
                  />
                  <div className="alert-level-badge" style={{
                    background: (levelColors[alert.level] || '#94a3b8') + '15',
                    color: levelColors[alert.level] || '#94a3b8'
                  }}>
                    {levelLabels[alert.level] || alert.level}
                  </div>
                  <div className="alert-content">
                    <div className="alert-title-row">
                      <span className="alert-item-title">{alert.title}</span>
                      <span className="alert-type-tag">{alert.type}</span>
                    </div>
                    <div className="alert-detail">{alert.detail}</div>
                    <div className="alert-meta">
                      {alert.source_ip && <span>IP: {alert.source_ip}</span>}
                      {alert.ab_variant && (
                        <span style={{ color: '#6366f1', fontWeight: 600 }}>竞选: {String(alert.ab_variant).toUpperCase()}</span>
                      )}
                      {alert.false_positive === 1 && (
                        <span style={{ color: '#f59e0b' }}>已标：误报</span>
                      )}
                      {alert.false_positive === 0 && (
                        <span style={{ color: '#059669' }}>已标：真实攻击</span>
                      )}
                      <span>{new Date(alert.created_at).toLocaleString('zh-CN')}</span>
                      <span className={`alert-status-tag ${alert.status}`}>
                        {statusLabels[alert.status] || alert.status}
                      </span>
                    </div>
                  </div>
                  <div className="alert-actions">
                    {alert.status === 'unread' && (
                      <button className="alert-action-btn" onClick={() => handleStatusChange(alert.id, 'read')}>
                        标记已读
                      </button>
                    )}
                    {(alert.status === 'unread' || alert.status === 'read') && (
                      <button className="alert-action-btn" onClick={() => handleStatusChange(alert.id, 'confirmed')}>
                        确认
                      </button>
                    )}
                    {alert.status !== 'ignored' && (
                      <button className="alert-action-btn muted" onClick={() => handleStatusChange(alert.id, 'ignored')}>
                        忽略
                      </button>
                    )}
                    {alert.ab_variant && (
                      <>
                        <button
                          className="alert-action-btn"
                          onClick={() => handleFeedback(alert.id, true)}
                          title="多模型竞选：记入按分支汇总的误报统计"
                        >
                          标为误报
                        </button>
                        <button
                          className="alert-action-btn"
                          onClick={() => handleFeedback(alert.id, false)}
                        >
                          标为真实攻击
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Alerts;
