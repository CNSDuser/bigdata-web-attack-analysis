import React, { useState, useEffect, useRef } from 'react';
import { scanAPI } from '../services/api';
import './SecurityCheckup.css';

const statusIcon = { pass: '✓', warning: '!', danger: '✕' };
const statusColor = { pass: '#10b981', warning: '#f59e0b', danger: '#ef4444' };
const riskColor = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabel = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const catLabel = { file: '文件', process: '进程', connection: '连接', ransomware: '勒索' };

const SecurityCheckup = () => {
  const [phase, setPhase] = useState('idle');
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const timerRef = useRef(null);
  const startRef = useRef(0);

  const runCheckup = async () => {
    setPhase('running');
    setElapsed(0);
    setResult(null);
    setError('');
    startRef.current = Date.now();

    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 500);

    try {
      const res = await scanAPI.checkup();
      clearInterval(timerRef.current);
      if (res?.data) {
        setResult(res.data);
        setPhase('done');
      } else {
        setError('体检返回数据异常');
        setPhase('idle');
      }
    } catch (err) {
      clearInterval(timerRef.current);
      setError('体检请求失败: ' + (err.response?.data?.message || err.message || '网络错误'));
      setPhase('idle');
    }
  };

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const score = result?.score || 0;
  const scoreColor = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';
  const scoreLabel = score >= 80 ? '安全' : score >= 60 ? '需关注' : '危险';

  return (
    <div className="checkup-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">安全体检</h1>
          <p className="dash-sub">一键检查系统安全状态 · 文件/进程/网络/行为全方位巡检</p>
        </div>
      </div>

      {error && <div className="checkup-error">{error}</div>}

      {/* Idle state */}
      {phase === 'idle' && (
        <div className="checkup-center">
          <div className="checkup-ring">
            <svg viewBox="0 0 200 200" className="ring-svg">
              <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(0,0,0,0.04)" strokeWidth="8" />
            </svg>
            <div className="ring-content">
              <div className="ring-icon">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="1.5">
                  <path d="M12 2L3 7v5c0 5.25 3.75 10.15 9 11.35C17.25 22.15 21 17.25 21 12V7L12 2z" />
                </svg>
              </div>
              <div className="ring-label">点击开始体检</div>
            </div>
          </div>

          <div className="checkup-scope">
            <div className="cs-title">体检检查项（全部真实执行）</div>
            <div className="cs-grid">
              <div className="cs-item"><span className="cs-dot" style={{background:'#2563eb'}}/>系统信息采集</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#6366f1'}}/>网络连接检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#8b5cf6'}}/>端口监听检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#0ea5e9'}}/>进程安全检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#14b8a6'}}/>启动项检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#10b981'}}/>Hosts 文件检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#f59e0b'}}/>关键目录文件扫描 + 熵值分析</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#ef4444'}}/>勒索行为检测</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#f97316'}}/>Web 攻击行为检查</div>
              <div className="cs-item"><span className="cs-dot" style={{background:'#64748b'}}/>文件变动监控</div>
            </div>
          </div>

          <button className="checkup-btn" onClick={runCheckup}>
            开始安全体检
          </button>
        </div>
      )}

      {/* Running state — real timer */}
      {phase === 'running' && (
        <div className="checkup-center">
          <div className="checkup-ring scanning">
            <svg viewBox="0 0 200 200" className="ring-svg">
              <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(0,0,0,0.04)" strokeWidth="8" />
              <circle cx="100" cy="100" r="88" fill="none" stroke="#2563eb" strokeWidth="8"
                strokeDasharray="138 553" strokeLinecap="round"
                style={{ transformOrigin: 'center', animation: 'checkupSpin 1.5s linear infinite' }} />
            </svg>
            <div className="ring-content">
              <div className="ring-elapsed">{elapsed}s</div>
              <div className="ring-label">正在体检中...</div>
            </div>
          </div>
          <div className="checkup-hint">后端正在执行系统信息采集、进程扫描、端口检查、文件遍历等 10 项检查</div>
        </div>
      )}

      {/* Result state */}
      {phase === 'done' && result && (
        <div className="checkup-result">
          <div className="cr-score-section">
            <div className="cr-score-ring" style={{ borderColor: scoreColor }}>
              <span className="cr-score-num" style={{ color: scoreColor }}>{score}</span>
              <span className="cr-score-unit">分</span>
            </div>
            <div className="cr-score-info">
              <div className="cr-score-level" style={{ color: scoreColor }}>{scoreLabel}</div>
              <div className="cr-score-desc">安全体检评分</div>
              {result.duration_ms && <div className="cr-score-time">耗时 {(result.duration_ms / 1000).toFixed(1)}s</div>}
            </div>
            <div className="cr-stats">
              <div className="cr-stat">
                <div className="cr-stat-val">{result.stats?.total_checks || 0}</div>
                <div className="cr-stat-label">检查项</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val" style={{ color: '#10b981' }}>{result.stats?.passed || 0}</div>
                <div className="cr-stat-label">通过</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val" style={{ color: '#f59e0b' }}>{result.stats?.warnings || 0}</div>
                <div className="cr-stat-label">警告</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val" style={{ color: '#ef4444' }}>{result.stats?.dangers || 0}</div>
                <div className="cr-stat-label">危险</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val">{result.stats?.files_scanned || 0}</div>
                <div className="cr-stat-label">文件扫描</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val">{result.stats?.processes || 0}</div>
                <div className="cr-stat-label">进程</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val">{result.stats?.ports_listened || 0}</div>
                <div className="cr-stat-label">监听端口</div>
              </div>
              <div className="cr-stat">
                <div className="cr-stat-val">{result.stats?.startup_items || 0}</div>
                <div className="cr-stat-label">启动项</div>
              </div>
            </div>
          </div>

          {result.system_info && (
            <div className="chart-box" style={{ marginTop: 20 }}>
              <div className="chart-box-title">系统信息</div>
              <div className="cr-sysinfo">
                <span><b>平台</b> {result.system_info.platform} {result.system_info.os_version || result.system_info.platform_release}</span>
                <span><b>架构</b> {result.system_info.architecture}</span>
                <span><b>主机名</b> {result.system_info.hostname}</span>
                {result.system_info.total_memory_gb && <span><b>内存</b> {result.system_info.total_memory_gb} GB</span>}
                {result.system_info.processor && <span><b>处理器</b> {result.system_info.processor}</span>}
              </div>
            </div>
          )}

          <div className="chart-box" style={{ marginTop: 20 }}>
            <div className="chart-box-title">检查项详情</div>
            <div className="cr-checks">
              {(result.checks || []).map((c, i) => (
                <div key={i} className={`cr-check-row ${c.status}`}>
                  <span className="cr-check-icon" style={{ color: statusColor[c.status], background: statusColor[c.status] + '15' }}>
                    {statusIcon[c.status]}
                  </span>
                  <span className="cr-check-name">{c.name}</span>
                  <span className="cr-check-detail">{c.detail}</span>
                  <span className="cr-check-status" style={{ color: statusColor[c.status] }}>
                    {c.status === 'pass' ? '通过' : c.status === 'warning' ? '警告' : '危险'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {result.findings?.length > 0 && (
            <div className="chart-box" style={{ marginTop: 20 }}>
              <div className="chart-box-title">发现的风险项 ({result.findings.length})</div>
              <div className="cr-findings">
                {result.findings.map((f, i) => (
                  <div key={i} className="cr-finding-row">
                    <span className="cr-finding-level" style={{ background: (riskColor[f.risk_level] || '#94a3b8') + '15', color: riskColor[f.risk_level] || '#94a3b8' }}>
                      {riskLabel[f.risk_level] || f.risk_level}
                    </span>
                    <span className="cr-finding-cat">{catLabel[f.category] || f.category}</span>
                    <span className="cr-finding-title">{f.title}</span>
                    <span className="cr-finding-detail">{f.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button className="checkup-btn" style={{ marginTop: 24 }} onClick={() => { setPhase('idle'); setResult(null); setError(''); }}>
            重新体检
          </button>
        </div>
      )}
    </div>
  );
};

export default SecurityCheckup;
