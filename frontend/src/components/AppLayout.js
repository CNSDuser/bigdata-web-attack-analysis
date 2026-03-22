import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import './AppLayout.css';

const navItems = [
  { key: '/', label: '首页' },
  { key: '/dashboard', label: '态势总览' },
  { key: '/detection', label: '攻击检测' },
  { key: '/analysis', label: '数据分析' },
  { key: '/reports', label: '安全报告' },
];

const AppLayout = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="app-root">
      <header className="topnav">
        <div className="topnav-inner">
          <div className="topnav-left">
            <div className="brand" onClick={() => navigate('/')}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L3 7v5c0 5.25 3.75 10.15 9 11.35C17.25 22.15 21 17.25 21 12V7L12 2z" fill="#2563eb"/>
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
                </span>
              ))}
            </nav>
          </div>
          <div className="topnav-right">
            <span className="status-badge">
              <span className="dot"></span>
              系统运行中
            </span>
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
