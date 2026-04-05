import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Grainient from '../components/Grainient';
import { authAPI } from '../services/api';
import './Landing.css';

const features = [
  { icon: '01', title: '日志解析', desc: '自动解析 Web 访问日志，提取 IP、URL、参数等关键字段，支持多种日志格式。' },
  { icon: '02', title: '智能检测', desc: '基于 XGBoost 与 Random Forest 双模型，准确识别 SQL 注入、XSS、扫描等攻击行为。' },
  { icon: '03', title: '风险评估', desc: '多维度风险评分体系，实时评估攻击威胁等级，自动标记高危 IP 并生成处置建议。' },
  { icon: '04', title: '态势感知', desc: '攻击趋势、来源分布、时间模式全方位可视化，构建完整的安全态势感知视图。' },
];

const stats = [
  { value: '96%', label: 'XGBoost 准确率' },
  { value: '94%', label: 'Random Forest 准确率' },
  { value: '4种', label: '攻击类型识别' },
  { value: '10+', label: '特征维度提取' },
];

const TOTAL_SECTIONS = 4;

const Landing = () => {
  const navigate = useNavigate();
  const [current, setCurrent] = useState(0);
  const [direction, setDirection] = useState('up');
  const [showAuth, setShowAuth] = useState(false);
  const [activeTab, setActiveTab] = useState('login');
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [registerForm, setRegisterForm] = useState({ username: '', password: '', confirmPwd: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const lockRef = useRef(false);

  const goTo = useCallback((idx, dir) => {
    if (idx < 0 || idx >= TOTAL_SECTIONS || idx === current || lockRef.current) return;
    lockRef.current = true;
    setDirection(dir);
    setCurrent(idx);
    setTimeout(() => { lockRef.current = false; }, 700);
  }, [current]);

  useEffect(() => {
    const onWheel = (e) => {
      if (showAuth) return;
      e.preventDefault();
      if (lockRef.current) return;
      if (e.deltaY > 0) goTo(current + 1, 'up');
      else if (e.deltaY < 0) goTo(current - 1, 'down');
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [current, goTo, showAuth]);

  useEffect(() => {
    let touchY = 0;
    const onTouchStart = (e) => { touchY = e.touches[0].clientY; };
    const onTouchEnd = (e) => {
      if (showAuth || lockRef.current) return;
      const dy = touchY - e.changedTouches[0].clientY;
      if (Math.abs(dy) < 40) return;
      if (dy > 0) goTo(current + 1, 'up');
      else goTo(current - 1, 'down');
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [current, goTo, showAuth]);

  const handleEnter = useCallback(() => {
    setShowAuth(true);
    setError('');
    setSuccess('');
  }, []);

  const handleClose = useCallback(() => {
    setShowAuth(false);
    setError('');
    setSuccess('');
    setActiveTab('login');
  }, []);

  const switchTab = useCallback((tab) => {
    setActiveTab(tab);
    setError('');
    setSuccess('');
  }, []);

  const [loading, setLoading] = useState(false);

  const handleLogin = useCallback(async () => {
    if (!loginForm.username || !loginForm.password) { setError('请填写完整信息'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await authAPI.login(loginForm.username, loginForm.password);
      if (!res?.token) {
        setError('服务器未返回令牌，请检查后端是否为 V4 且接口正常');
        return;
      }
      localStorage.setItem('token', res.token);
      localStorage.setItem('user', JSON.stringify(res.user || {}));
      navigate('/home');
    } catch (err) {
      const d = err.response?.data;
      const msg =
        typeof d === 'string' ? d : d?.message || err.message || '登录失败，请重试';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [loginForm, navigate]);

  const handleRegister = useCallback(async () => {
    if (!registerForm.username || !registerForm.password) { setError('请填写完整信息'); return; }
    if (registerForm.password !== registerForm.confirmPwd) { setError('两次密码不一致'); return; }
    if (registerForm.password.length < 6) { setError('密码长度至少 6 位'); return; }
    setLoading(true);
    setError('');
    try {
      await authAPI.register(registerForm.username, registerForm.password);
      setSuccess('注册成功，请登录');
      setActiveTab('login');
      setLoginForm({ username: registerForm.username, password: '' });
      setRegisterForm({ username: '', password: '', confirmPwd: '' });
    } catch (err) {
      const d = err.response?.data;
      const msg =
        typeof d === 'string' ? d : d?.message || err.message || '注册失败，请重试';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [registerForm]);

  const handleKeyDown = useCallback((e, action) => { if (e.key === 'Enter') action(); }, []);

  const sectionClass = (idx) => {
    if (idx !== current) return 'lp-section lp-section-hidden';
    return `lp-section lp-section-active lp-enter-${direction}`;
  };

  return (
    <div className="landing-page">
      <div className="landing-bg">
        <Grainient
          color1="#e0e7ff"
          color2="#c7d2fe"
          color3="#f0f2f5"
          timeSpeed={0.12}
          contrast={1.1}
          saturation={0.8}
          grainAmount={0.04}
          warpAmplitude={80}
          warpFrequency={3}
          warpSpeed={0.8}
          noiseScale={1.5}
          rotationAmount={200}
          blendSoftness={0.15}
        />
      </div>

      {/* 页面指示器 */}
      <div className="lp-dots">
        {Array.from({ length: TOTAL_SECTIONS }).map((_, i) => (
          <span key={i} className={`lp-dot ${i === current ? 'active' : ''}`} onClick={() => goTo(i, i > current ? 'up' : 'down')} />
        ))}
      </div>

      {/* Section 0: Hero */}
      <div className={sectionClass(0)}>
        <div className="lp-hero">
          <div className="lp-badge blur-reveal" style={{ animationDelay: '0.1s' }}>基于大数据 · 机器学习驱动</div>
          <h1 className="lp-hero-title blur-reveal" style={{ animationDelay: '0.2s' }}>
            <span className="lp-title-line">
              <span className="lp-title-static"><span className="lp-title-en">Web</span>攻击行为分析</span>
              <span className="lp-title-shimmer" aria-hidden="true"><span className="lp-title-en">Web</span>攻击行为分析</span>
            </span>
            <br />
            <span className="lp-title-line">
              <span className="lp-title-static">安全态势感知系统</span>
              <span className="lp-title-shimmer" aria-hidden="true">安全态势感知系统</span>
            </span>
          </h1>
          <p className="lp-hero-desc blur-reveal" style={{ animationDelay: '0.4s' }}>
            利用大数据分析与机器学习技术，对 Web 日志进行深度解析，<br />
            实时检测 SQL 注入、XSS、扫描攻击等威胁，构建全面的安全防护体系。
          </p>
          <button className="landing-enter-btn blur-reveal" style={{ animationDelay: '0.6s' }} onClick={handleEnter}>
            开始使用 <span className="arrow">&rarr;</span>
          </button>
          <div className="lp-stats blur-reveal" style={{ animationDelay: '0.7s' }}>
            {stats.map((s, i) => (
              <div key={i} className="lp-stat">
                <div className="lp-stat-value">{s.value}</div>
                <div className="lp-stat-label">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 1: 核心功能 */}
      <div className={sectionClass(1)}>
        <div className="lp-module">
          <h2 className="lp-module-title">核心功能</h2>
          <p className="lp-module-sub">覆盖从数据采集到可视化展示的完整安全分析流程</p>
          <div className="lp-features-grid">
            {features.map((f, i) => (
              <div key={i} className="lp-feature-card">
                <div className="lp-feature-icon">{f.icon}</div>
                <h3 className="lp-feature-title">{f.title}</h3>
                <p className="lp-feature-desc">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 2: 攻击类型 */}
      <div className={sectionClass(2)}>
        <div className="lp-module">
          <h2 className="lp-module-title">支持的攻击类型检测</h2>
          <p className="lp-module-sub">覆盖主流 Web 攻击场景</p>
          <div className="lp-attacks-grid">
            <div className="lp-attack-card sql">
              <div className="lp-attack-label">SQL 注入</div>
              <div className="lp-attack-risk high">高危</div>
              <p>检测 UNION、SELECT、DROP 等恶意 SQL 语句注入行为</p>
            </div>
            <div className="lp-attack-card xss">
              <div className="lp-attack-label">XSS 攻击</div>
              <div className="lp-attack-risk medium">中危</div>
              <p>识别 &lt;script&gt;、onerror、javascript: 等跨站脚本攻击特征</p>
            </div>
            <div className="lp-attack-card scan">
              <div className="lp-attack-label">扫描攻击</div>
              <div className="lp-attack-risk low">低危</div>
              <p>发现对 /admin、/.env、/phpMyAdmin 等敏感路径的扫描行为</p>
            </div>
            <div className="lp-attack-card normal">
              <div className="lp-attack-label">正常请求</div>
              <div className="lp-attack-risk safe">正常</div>
              <p>准确区分正常访问流量，降低误报率，保障业务连续性</p>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: CTA */}
      <div className={sectionClass(3)}>
        <div className="lp-module lp-cta">
          <h2 className="lp-cta-title">立即开始安全分析</h2>
          <p className="lp-cta-desc">系统已内置示例数据，点击进入控制台即可体验完整功能</p>
          <button className="landing-enter-btn" onClick={handleEnter}>
            进入控制台 <span className="arrow">&rarr;</span>
          </button>
        </div>
      </div>

      {/* 底部装饰 */}
      <div className="landing-footer">
        <span className="dot"></span>
        <span>System Ready</span>
      </div>

      {/* 登录注册弹窗 */}
      {showAuth && (
        <div className="landing-overlay">
          <div className="auth-card" onClick={e => e.stopPropagation()}>
            <button className="auth-close" onClick={handleClose}>&times;</button>
            {activeTab === 'login' ? (
              <>
                <div className="auth-header">
                  <h2 className="auth-title">Welcome Back</h2>
                  <p className="auth-subtitle">Sign in to continue to your dashboard</p>
                </div>
                {error && <p className="auth-error">{error}</p>}
                {success && <p className="auth-success">{success}</p>}
                <div className="auth-form">
                  <div className="auth-field">
                    <label className="auth-label">Username</label>
                    <input className="auth-input" type="text" placeholder="Enter your username" value={loginForm.username}
                      onChange={e => setLoginForm(f => ({ ...f, username: e.target.value }))}
                      onKeyDown={e => handleKeyDown(e, handleLogin)} />
                  </div>
                  <div className="auth-field">
                    <label className="auth-label">Password</label>
                    <input className="auth-input" type="password" placeholder="Enter your password" value={loginForm.password}
                      onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                      onKeyDown={e => handleKeyDown(e, handleLogin)} />
                  </div>
                  <button className="auth-primary-btn" onClick={handleLogin} disabled={loading}>
                    {loading ? 'Signing in...' : 'Sign In'}
                  </button>
                </div>
                <p className="auth-switch">
                  Don't have an account?{' '}
                  <span className="auth-switch-link" onClick={() => switchTab('register')}>Create Account</span>
                </p>
              </>
            ) : (
              <>
                <div className="auth-header">
                  <h2 className="auth-title">Create Account</h2>
                  <p className="auth-subtitle">Sign up to get started with the system</p>
                </div>
                {error && <p className="auth-error">{error}</p>}
                {success && <p className="auth-success">{success}</p>}
                <div className="auth-form">
                  <div className="auth-field">
                    <label className="auth-label">Username</label>
                    <input className="auth-input" type="text" placeholder="Choose a username" value={registerForm.username}
                      onChange={e => setRegisterForm(f => ({ ...f, username: e.target.value }))}
                      onKeyDown={e => handleKeyDown(e, handleRegister)} />
                  </div>
                  <div className="auth-field">
                    <label className="auth-label">Password</label>
                    <input className="auth-input" type="password" placeholder="At least 6 characters" value={registerForm.password}
                      onChange={e => setRegisterForm(f => ({ ...f, password: e.target.value }))}
                      onKeyDown={e => handleKeyDown(e, handleRegister)} />
                  </div>
                  <div className="auth-field">
                    <label className="auth-label">Confirm Password</label>
                    <input className="auth-input" type="password" placeholder="Repeat your password" value={registerForm.confirmPwd}
                      onChange={e => setRegisterForm(f => ({ ...f, confirmPwd: e.target.value }))}
                      onKeyDown={e => handleKeyDown(e, handleRegister)} />
                  </div>
                  <button className="auth-primary-btn" onClick={handleRegister} disabled={loading}>
                    {loading ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
                <p className="auth-switch">
                  Already have an account?{' '}
                  <span className="auth-switch-link" onClick={() => switchTab('login')}>Sign In</span>
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Landing;
