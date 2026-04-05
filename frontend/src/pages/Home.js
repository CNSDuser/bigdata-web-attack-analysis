import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { uploadAPI, alertAPI } from '../services/api';
import './Home.css';

const quickLinks = [
  { no: '01', title: '安全体检', desc: '一键检查系统安全状态，文件/进程/网络全方位巡检', path: '/checkup' },
  { no: '02', title: '风险扫描', desc: '快速/全盘/自定义扫描，恶意文件与勒索行为检测', path: '/scan' },
  { no: '03', title: '态势总览', desc: '安全评分、攻击趋势、高危来源与实时告警一览', path: '/dashboard' },
  { no: '04', title: '威胁检测', desc: '上传日志或使用示例数据，运行 AI 模型进行攻击检测', path: '/detection' },
  { no: '05', title: '多维分析', desc: '时间/IP/URL 多维度关联分析与 IP 画像', path: '/analysis' },
  { no: '06', title: '安全报告', desc: '综合安全评分、高危 IP 列表、处置建议与导出', path: '/reports' },
];

const riskColors = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabels = { critical: '严重', high: '高危', medium: '中危', low: '低危' };

const Home = () => {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [alertCounts, setAlertCounts] = useState({ total: 0, unread: 0, by_level: {} });

  useEffect(() => {
    uploadAPI.getTasks().then(res => {
      if (res?.data) setTasks(res.data.slice(0, 5));
    }).catch(() => {});
    alertAPI.getCounts().then(res => {
      if (res?.data) setAlertCounts(res.data);
    }).catch(() => {});
  }, []);

  const handleDeleteTask = async (e, taskId) => {
    e.stopPropagation();
    try {
      await uploadAPI.deleteTask(taskId);
      setTasks(prev => prev.filter(t => t.id !== taskId));
    } catch { /* ignore */ }
  };

  return (
    <div className="home-page">
      <section className="hero">
        <h1 className="hero-title">
          <span className="title-line">
            <span className="title-static"><span className="title-en">Web</span>攻击行为分析</span>
            <span className="title-shimmer" aria-hidden="true"><span className="title-en">Web</span>攻击行为分析</span>
          </span>
          <br />
          <span className="title-line">
            <span className="title-static">安全态势感知系统</span>
            <span className="title-shimmer" aria-hidden="true">安全态势感知系统</span>
          </span>
        </h1>
        <p className="hero-desc">
          利用大数据分析与机器学习技术，对 Web 日志进行深度解析，<br />
          实时检测 SQL 注入、XSS、扫描攻击等威胁，构建全面的安全防护体系。
        </p>
      </section>

      <div className="quick-grid">
        {quickLinks.map((item, i) => (
          <div key={i} className="quick-card" onClick={() => navigate(item.path)}>
            <span className="quick-no">{item.no}</span>
            <h3 className="quick-title">{item.title}</h3>
            <p className="quick-desc">{item.desc}</p>
            <span className="quick-arrow">→</span>
          </div>
        ))}
      </div>

      {/* 最近任务 + 告警概览 */}
      <div className="home-bottom-grid">
        <div className="home-panel">
          <div className="panel-header">
            <h3 className="panel-title">最近分析任务</h3>
            <span className="panel-link" onClick={() => navigate('/detection')}>查看全部 →</span>
          </div>
          {tasks.length === 0 ? (
            <div className="panel-empty">暂无分析任务，前往攻击检测页面上传日志开始分析</div>
          ) : (
            <div className="task-list">
              {tasks.map(task => (
                <div key={task.id} className="task-row">
                  <div className="task-info">
                    <div className="task-name">{task.name}</div>
                    <div className="task-meta">
                      <span>{task.source}</span>
                      <span>{task.model_type}</span>
                      <span>{new Date(task.created_at).toLocaleString('zh-CN')}</span>
                    </div>
                  </div>
                  <div className="task-stats">
                    <span className="task-samples">{task.total_samples} 条</span>
                    <span className="task-attacks" style={{ color: '#ef4444' }}>{task.attack_count} 攻击</span>
                    <span className="task-risk" style={{
                      background: (riskColors[task.risk_level] || '#10b981') + '15',
                      color: riskColors[task.risk_level] || '#10b981'
                    }}>
                      {riskLabels[task.risk_level] || '低危'}
                    </span>
                    <button className="task-delete" onClick={(e) => handleDeleteTask(e, task.id)} title="删除">×</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="home-panel">
          <div className="panel-header">
            <h3 className="panel-title">告警概览</h3>
            <span className="panel-link" onClick={() => navigate('/alerts')}>查看全部 →</span>
          </div>
          <div className="alert-overview">
            <div className="alert-stat-big">
              <div className="alert-stat-num">{alertCounts.unread}</div>
              <div className="alert-stat-label">未读告警</div>
            </div>
            <div className="alert-stat-big">
              <div className="alert-stat-num">{alertCounts.total}</div>
              <div className="alert-stat-label">总告警数</div>
            </div>
            <div className="alert-levels">
              {['critical', 'high', 'medium', 'low'].map(level => (
                <div key={level} className="alert-level-row">
                  <span className="alert-level-dot" style={{ background: riskColors[level] }} />
                  <span className="alert-level-name">{riskLabels[level]}</span>
                  <span className="alert-level-count">{alertCounts.by_level?.[level] || 0}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;
