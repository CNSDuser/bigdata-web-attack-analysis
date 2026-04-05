import React, { useState, useEffect, useRef } from 'react';
import { scanAPI } from '../services/api';
import './RiskScan.css';

const riskColor = { critical: '#ef4444', high: '#f97316', medium: '#f59e0b', low: '#10b981' };
const riskLabel = { critical: '严重', high: '高危', medium: '中危', low: '低危' };
const catLabel = { file: '文件', process: '进程', connection: '连接', request: '请求', ransomware: '勒索' };

const SCAN_MODES = [
  { key: 'quick', title: '快速扫描', desc: '扫描 Downloads、Desktop、Documents 等关键目录 + 进程 + 网络连接 + 勒索检测', icon: '⚡', time: '约 3-8 秒' },
  { key: 'full', title: '全盘扫描', desc: '扫描用户主目录下所有文件（最多 5000 个）+ 全量进程与连接', icon: '🔍', time: '约 10-30 秒' },
  { key: 'custom', title: '自定义扫描', desc: '指定任意目录路径进行定向文件扫描 + 进程与连接检查', icon: '📁', time: '取决于目录大小' },
];

const RiskScan = () => {
  const [phase, setPhase] = useState('select');
  const [scanType, setScanType] = useState('quick');
  const [customPath, setCustomPath] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const timerRef = useRef(null);
  const startRef = useRef(0);

  const startScan = async () => {
    if (scanType === 'custom' && !customPath.trim()) return;
    setPhase('scanning');
    setElapsed(0);
    setResult(null);
    setError('');
    startRef.current = Date.now();

    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 500);

    try {
      const res = await scanAPI.scan(scanType, customPath);
      clearInterval(timerRef.current);
      if (res?.data) {
        setResult(res.data);
        setPhase('result');
      } else {
        setError('扫描返回数据异常');
        setPhase('select');
      }
    } catch (err) {
      clearInterval(timerRef.current);
      setError('扫描请求失败: ' + (err.response?.data?.message || err.message || '网络错误'));
      setPhase('select');
    }
  };

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  return (
    <div className="scan-page">
      <div className="dash-header">
        <div>
          <h1 className="dash-title">风险扫描</h1>
          <p className="dash-sub">恶意文件检测 · 勒索行为识别 · 异常进程与连接巡检</p>
        </div>
      </div>

      {error && <div className="scan-error">{error}</div>}

      {/* Mode select */}
      {phase === 'select' && (
        <>
          <div className="scan-modes">
            {SCAN_MODES.map(m => (
              <div key={m.key} className={`scan-mode-card ${scanType === m.key ? 'active' : ''}`}
                onClick={() => setScanType(m.key)}>
                <div className="smc-icon">{m.icon}</div>
                <div className="smc-title">{m.title}</div>
                <div className="smc-desc">{m.desc}</div>
                <div className="smc-time">{m.time}</div>
              </div>
            ))}
          </div>

          {scanType === 'custom' && (
            <div className="scan-custom-input">
              <input className="profile-input" placeholder="输入要扫描的目录路径，如 /Users/xxx/Documents 或 C:\Users\xxx\Downloads"
                value={customPath} onChange={e => setCustomPath(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && startScan()} />
            </div>
          )}

          <div className="scan-detail-box">
            <div className="scan-detail-title">扫描内容说明</div>
            <div className="scan-detail-grid">
              <div className="scan-detail-item">
                <span className="sdi-icon">📄</span>
                <div>
                  <div className="sdi-name">文件风险扫描</div>
                  <div className="sdi-desc">检测可疑扩展名（.exe/.dll/.bat/.ps1 等）、双扩展名伪装、隐藏可执行文件、文件名恶意关键词、文件熵值异常（加密/壳）、异常大小文件</div>
                </div>
              </div>
              <div className="scan-detail-item">
                <span className="sdi-icon">🔒</span>
                <div>
                  <div className="sdi-name">勒索行为检测</div>
                  <div className="sdi-desc">检测已知勒索加密后缀（.wncry/.locky/.cerber 等 20+）、赎金提示文件、短时间内大量文件被加密重命名</div>
                </div>
              </div>
              <div className="scan-detail-item">
                <span className="sdi-icon">⚙️</span>
                <div>
                  <div className="sdi-name">进程巡检</div>
                  <div className="sdi-desc">全量进程扫描，匹配挖矿（xmrig/stratum）、渗透工具（mimikatz/metasploit/nmap）、后门（keylogger/rat）等关键词</div>
                </div>
              </div>
              <div className="scan-detail-item">
                <span className="sdi-icon">🌐</span>
                <div>
                  <div className="sdi-name">网络连接检查</div>
                  <div className="sdi-desc">检查所有已建立连接，识别到高危端口（4444/6667/31337/12345 等）的外连行为</div>
                </div>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'center', marginTop: 28 }}>
            <button className="checkup-btn" onClick={startScan}>
              开始{SCAN_MODES.find(m => m.key === scanType)?.title}
            </button>
          </div>
        </>
      )}

      {/* Scanning — real waiting */}
      {phase === 'scanning' && (
        <div className="scan-progress-section">
          <div className="scan-progress-ring">
            <svg viewBox="0 0 160 160" className="sp-svg">
              <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(0,0,0,0.04)" strokeWidth="6" />
              <circle cx="80" cy="80" r="70" fill="none" stroke="#2563eb" strokeWidth="6"
                strokeDasharray="110 440" strokeLinecap="round"
                style={{ transform: 'rotate(-90deg)', transformOrigin: 'center', animation: 'spinRing 1.5s linear infinite' }} />
            </svg>
            <div className="sp-content">
              <div className="sp-elapsed">{elapsed}s</div>
              <div className="sp-label">正在扫描中...</div>
            </div>
          </div>
          <div className="sp-mode-tag">{SCAN_MODES.find(m => m.key === scanType)?.title}</div>
          <div className="sp-hint">后端正在执行真实文件遍历、进程检查与连接分析</div>
        </div>
      )}

      {/* Result */}
      {phase === 'result' && result && (
        <div className="scan-result">
          <div className="sr-summary">
            <div className={`sr-status ${result.total_findings === 0 ? 'safe' : 'risk'}`}>
              <div className="sr-status-icon">{result.total_findings === 0 ? '✓' : '!'}</div>
              <div className="sr-status-text">
                {result.total_findings === 0 ? '未发现风险项' : `发现 ${result.total_findings} 个风险项`}
              </div>
            </div>
            <div className="sr-stats">
              <div className="sr-stat">
                <div className="sr-stat-val">{result.files_scanned}</div>
                <div className="sr-stat-label">文件扫描</div>
              </div>
              <div className="sr-stat">
                <div className="sr-stat-val">{result.processes_checked}</div>
                <div className="sr-stat-label">进程检查</div>
              </div>
              <div className="sr-stat">
                <div className="sr-stat-val">{result.connections_checked}</div>
                <div className="sr-stat-label">连接检查</div>
              </div>
              <div className="sr-stat">
                <div className="sr-stat-val" style={{ color: '#ef4444' }}>{result.risk_summary?.critical_high || 0}</div>
                <div className="sr-stat-label">高危</div>
              </div>
              <div className="sr-stat">
                <div className="sr-stat-val" style={{ color: '#f59e0b' }}>{result.risk_summary?.medium || 0}</div>
                <div className="sr-stat-label">中危</div>
              </div>
              <div className="sr-stat">
                <div className="sr-stat-val">{(result.duration_ms / 1000).toFixed(1)}s</div>
                <div className="sr-stat-label">耗时</div>
              </div>
            </div>
          </div>

          {result.findings?.length > 0 && (
            <div className="chart-box" style={{ marginTop: 20 }}>
              <div className="chart-box-title">风险详情 ({result.findings.length})</div>
              <div className="sr-findings">
                {result.findings.map((f, i) => (
                  <div key={i} className="sr-finding">
                    <span className="sr-f-level" style={{ background: (riskColor[f.risk_level] || '#94a3b8') + '15', color: riskColor[f.risk_level] }}>
                      {riskLabel[f.risk_level] || f.risk_level}
                    </span>
                    <span className="sr-f-cat">{catLabel[f.category] || f.category}</span>
                    <div className="sr-f-info">
                      <div className="sr-f-title">{f.title}</div>
                      <div className="sr-f-detail">{f.detail}</div>
                      {f.path && <div className="sr-f-path">{f.path}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.total_findings === 0 && (
            <div className="chart-box" style={{ marginTop: 20 }}>
              <div className="sr-safe-detail">
                <div className="sr-safe-icon">✓</div>
                <div className="sr-safe-text">
                  扫描了 {result.files_scanned} 个文件、{result.processes_checked} 个进程、{result.connections_checked} 个网络连接，
                  未发现恶意文件、可疑进程、高危连接或勒索行为。
                </div>
              </div>
            </div>
          )}

          <div style={{ textAlign: 'center', marginTop: 24, display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button className="checkup-btn" onClick={() => setPhase('select')}>重新扫描</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RiskScan;
