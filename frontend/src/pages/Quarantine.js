import React, { useState, useEffect, useCallback } from 'react';
import { scanAPI } from '../services/api';
import './Quarantine.css';

const riskColor = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabel = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const catLabel = { file: '文件', process: '进程', connection: '连接', request: '请求', ransomware: '勒索' };
const statusLabel = { quarantined: '已隔离', whitelisted: '白名单', deleted: '已删除', restored: '已恢复' };
const statusColor = { quarantined: '#f59e0b', whitelisted: '#10b981', deleted: '#94a3b8', restored: '#3b82f6' };

const Quarantine = () => {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [statusFilter, setStatusFilter] = useState(null);
  const [catFilter, setCatFilter] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, countsRes] = await Promise.all([
        scanAPI.getQuarantine({ status: statusFilter, category: catFilter }),
        scanAPI.getQuarantineCounts(),
      ]);
      setItems(itemsRes?.data || []);
      setCounts(countsRes?.data || {});
    } catch { /* ignore */ }
    setLoading(false);
  }, [statusFilter, catFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleStatusChange = async (id, newStatus) => {
    try {
      await scanAPI.updateQuarantineStatus(id, newStatus);
      fetchData();
    } catch { /* ignore */ }
  };

  const handleBatchAction = async (newStatus) => {
    if (!selected.length) return;
    try {
      await scanAPI.batchQuarantineStatus(selected, newStatus);
      setSelected([]);
      fetchData();
    } catch { /* ignore */ }
  };

  const toggleSelect = (id) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const toggleAll = () => {
    if (selected.length === items.length) setSelected([]);
    else setSelected(items.map(i => i.id));
  };

  const categories = counts.categories || {};

  return (
    <div className="quarantine-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">风险隔离区</h1>
          <p className="dash-sub">集中管理扫描发现的可疑文件、进程与连接</p>
        </div>
        <button className="btn-outline" onClick={fetchData} disabled={loading}>
          {loading ? '加载中...' : '↻ 刷新'}
        </button>
      </div>

      {/* Stats */}
      <div className="q-stat-cards">
        <div className="q-stat-card" onClick={() => setStatusFilter(null)}>
          <div className="q-sc-val">{counts.total || 0}</div>
          <div className="q-sc-label">全部</div>
        </div>
        <div className="q-stat-card" onClick={() => setStatusFilter('quarantined')}>
          <div className="q-sc-val" style={{ color: '#f59e0b' }}>{counts.quarantined || 0}</div>
          <div className="q-sc-label">已隔离</div>
        </div>
        <div className="q-stat-card" onClick={() => setStatusFilter('whitelisted')}>
          <div className="q-sc-val" style={{ color: '#10b981' }}>{counts.whitelisted || 0}</div>
          <div className="q-sc-label">白名单</div>
        </div>
        <div className="q-stat-card" onClick={() => setStatusFilter('deleted')}>
          <div className="q-sc-val" style={{ color: '#94a3b8' }}>{counts.deleted || 0}</div>
          <div className="q-sc-label">已删除</div>
        </div>
        {Object.entries(categories).map(([cat, cnt]) => (
          <div key={cat} className="q-stat-card" onClick={() => setCatFilter(catFilter === cat ? null : cat)}>
            <div className="q-sc-val">{cnt}</div>
            <div className="q-sc-label">{catLabel[cat] || cat}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="q-filters">
        <div className="q-filter-group">
          <span className="q-filter-label">状态：</span>
          {[null, 'quarantined', 'whitelisted', 'deleted'].map(s => (
            <span key={s || 'all'} className={`q-filter-tag ${statusFilter === s ? 'active' : ''}`}
              onClick={() => setStatusFilter(s)}>
              {s ? statusLabel[s] : '全部'}
            </span>
          ))}
        </div>
        <div className="q-filter-group">
          <span className="q-filter-label">类型：</span>
          {[null, 'file', 'process', 'connection'].map(c => (
            <span key={c || 'all'} className={`q-filter-tag ${catFilter === c ? 'active' : ''}`}
              onClick={() => setCatFilter(c)}>
              {c ? catLabel[c] : '全部'}
            </span>
          ))}
        </div>
        {selected.length > 0 && (
          <div className="q-batch-actions">
            <span className="q-batch-count">已选 {selected.length} 项</span>
            <button className="q-batch-btn" onClick={() => handleBatchAction('whitelisted')}>加入白名单</button>
            <button className="q-batch-btn danger" onClick={() => handleBatchAction('deleted')}>删除</button>
          </div>
        )}
      </div>

      {/* List */}
      <div className="chart-box">
        {items.length === 0 ? (
          <div className="q-empty">
            <div className="q-empty-icon">✓</div>
            <div className="q-empty-text">隔离区为空，未发现风险项</div>
            <div className="q-empty-hint">运行安全体检或风险扫描后，发现的风险项将显示在此处</div>
          </div>
        ) : (
          <>
            <div className="q-list-header">
              <label className="q-check-all">
                <input type="checkbox" checked={selected.length === items.length && items.length > 0}
                  onChange={toggleAll} />
                全选
              </label>
              <span className="q-list-count">共 {items.length} 项</span>
            </div>
            <div className="q-list">
              {items.map(item => (
                <div key={item.id} className={`q-item ${selected.includes(item.id) ? 'selected' : ''}`}>
                  <input type="checkbox" className="q-item-check"
                    checked={selected.includes(item.id)} onChange={() => toggleSelect(item.id)} />
                  <span className="q-item-level" style={{
                    background: (riskColor[item.risk_level] || '#94a3b8') + '15',
                    color: riskColor[item.risk_level] || '#94a3b8'
                  }}>{riskLabel[item.risk_level] || item.risk_level}</span>
                  <span className="q-item-cat">{catLabel[item.category] || item.category}</span>
                  <div className="q-item-info">
                    <div className="q-item-title">{item.title}</div>
                    <div className="q-item-detail">{item.detail}</div>
                    {item.path && <div className="q-item-path">{item.path}</div>}
                  </div>
                  <span className="q-item-status" style={{ color: statusColor[item.status] }}>
                    {statusLabel[item.status] || item.status}
                  </span>
                  <div className="q-item-actions">
                    {item.status === 'quarantined' && (
                      <>
                        <button className="q-action-btn" onClick={() => handleStatusChange(item.id, 'whitelisted')}>白名单</button>
                        <button className="q-action-btn danger" onClick={() => handleStatusChange(item.id, 'deleted')}>删除</button>
                      </>
                    )}
                    {item.status === 'whitelisted' && (
                      <button className="q-action-btn" onClick={() => handleStatusChange(item.id, 'quarantined')}>撤回</button>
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

export default Quarantine;
