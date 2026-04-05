import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Grainient from './Grainient';
import { authAPI, alertAPI } from '../services/api';
import './AppLayout.css';

const navItems = [
  { key: '/home', label: '首页' },
  { key: '/checkup', label: '安全体检' },
  { key: '/scan', label: '风险扫描' },
  { key: '/dashboard', label: '态势总览' },
  { key: '/detection', label: '威胁检测' },
  { key: '/analysis', label: '多维分析' },
  { key: '/models', label: '模型管理' },
  { key: '/quarantine', label: '隔离区' },
  { key: '/alerts', label: '告警中心' },
  { key: '/reports', label: '安全报告' },
];

const AppLayout = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const menuRef = useRef(null);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try { setUser(JSON.parse(stored)); } catch { /* ignore */ }
    }
    alertAPI.getCounts().then(res => {
      if (res?.data?.unread) setUnreadAlerts(res.data.unread);
    }).catch(() => {});
    const interval = setInterval(() => {
      alertAPI.getCounts().then(res => {
        if (res?.data?.unread !== undefined) setUnreadAlerts(res.data.unread);
      }).catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleLogout = useCallback(async () => {
    try { await authAPI.logout(); } catch { /* ignore */ }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/');
  }, [navigate]);

  const username = user?.username || 'User';
  const initial = username.charAt(0).toUpperCase();

  return (
    <div className="app-root">
      <div className="app-bg">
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
      <header className="topnav">
        <div className="topnav-inner">
          <div className="topnav-left">
            <div className="brand" onClick={() => navigate('/home')}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L3 7v5c0 5.25 3.75 10.15 9 11.35C17.25 22.15 21 17.25 21 12V7L12 2z" fill="#60a5fa"/>
              </svg>
              <span className="brand-name">Web 安全感知系统</span>
            </div>
            <nav className="nav-links">
              {navItems.map(item => (
                <span
                  key={item.key}
                  className={`nav-item ${location.pathname === item.key ? 'active' : ''}`}
                  onClick={() => navigate(item.key)}
                >
                  {item.label}
                  {item.key === '/alerts' && unreadAlerts > 0 && (
                    <span className="nav-badge">{unreadAlerts > 99 ? '99+' : unreadAlerts}</span>
                  )}
                </span>
              ))}
            </nav>
          </div>
          <div className="topnav-right">
            <span className="status-badge">
              <span className="dot"></span>
              系统运行中
            </span>
            <div className="user-menu" ref={menuRef}>
              <div className="user-trigger" onClick={() => setMenuOpen(!menuOpen)}>
                <div className="user-avatar">{initial}</div>
                <span className="user-name">{username}</span>
                <svg className={`user-chevron ${menuOpen ? 'open' : ''}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              {menuOpen && (
                <div className="user-dropdown">
                  <div className="dropdown-header">
                    <div className="dropdown-avatar">{initial}</div>
                    <div>
                      <div className="dropdown-username">{username}</div>
                      <div className="dropdown-role">系统用户</div>
                    </div>
                  </div>
                  <div className="dropdown-divider" />
                  <div className="dropdown-item" onClick={() => { setMenuOpen(false); }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    个人信息
                  </div>
                  <div className="dropdown-item" onClick={() => { setMenuOpen(false); }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    修改密码
                  </div>
                  <div className="dropdown-divider" />
                  <div className="dropdown-item danger" onClick={handleLogout}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                    退出登录
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="main-content">
        {children}
      </main>
    </div>
  );
};

export default AppLayout;
