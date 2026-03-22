import React from 'react';
import { useNavigate } from 'react-router-dom';
import './Home.css';

const features = [
  {
    icon: '01',
    title: '日志解析',
    desc: '自动解析 Web 访问日志，提取 IP、URL、参数等关键字段，支持多种日志格式。',
  },
  {
    icon: '02',
    title: '智能检测',
    desc: '基于 XGBoost 与 Random Forest 双模型，准确识别 SQL 注入、XSS、扫描等攻击行为。',
  },
  {
    icon: '03',
    title: '风险评估',
    desc: '多维度风险评分体系，实时评估攻击威胁等级，自动标记高危 IP 并生成处置建议。',
  },
  {
    icon: '04',
    title: '态势感知',
    desc: '攻击趋势、来源分布、时间模式全方位可视化，构建完整的安全态势感知视图。',
  },
];

const stats = [
  { value: '96%', label: 'XGBoost 准确率' },
  { value: '94%', label: 'Random Forest 准确率' },
  { value: '4种', label: '攻击类型识别' },
  { value: '10+', label: '特征维度提取' },
];

const Home = () => {
  const navigate = useNavigate();

  return (
    <div className="home-page">
      {/* Hero */}
      <section className="hero">
        <div className="hero-badge">基于大数据 · 机器学习驱动</div>
        <h1 className="hero-title">
          {/* 行1：静态底色文字（始终可见） */}
          <span className="title-line">
            <span className="title-static">
              <span className="title-en">Web</span>攻击行为分析
            </span>
            {/* 行1：扫光层，background-clip:text，严格裁剪在字形内 */}
            <span className="title-shimmer" aria-hidden="true">
              <span className="title-en">Web</span>攻击行为分析
            </span>
          </span>
          <br />
          {/* 行2 */}
          <span className="title-line">
            <span className="title-static">安全态势感知系统</span>
            <span className="title-shimmer" aria-hidden="true">安全态势感知系统</span>
          </span>
        </h1>
        <p className="hero-desc">
          利用大数据分析与机器学习技术，对 Web 日志进行深度解析，<br />
          实时检测 SQL 注入、XSS、扫描攻击等威胁，构建全面的安全防护体系。
        </p>
        <div className="hero-actions">
          <button className="btn-primary" onClick={() => navigate('/dashboard')}>
            进入控制台 →
          </button>
          <button className="btn-secondary" onClick={() => navigate('/detection')}>
            开始检测
          </button>
        </div>
      </section>

      {/* Stats */}
      <section className="stats-row">
        {stats.map((s, i) => (
          <div key={i} className="stat-item">
            <div className="stat-value">{s.value}</div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </section>

      {/* Features */}
      <section className="features-section">
        <div className="section-header">
          <h2 className="section-title">核心功能</h2>
          <p className="section-sub">覆盖从数据采集到可视化展示的完整安全分析流程</p>
        </div>
        <div className="features-grid">
          {features.map((f, i) => (
            <div key={i} className="feature-card">
              <div className="feature-icon">{f.icon}</div>
              <h3 className="feature-title">{f.title}</h3>
              <p className="feature-desc">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Attack types */}
      <section className="attacks-section">
        <div className="section-header">
          <h2 className="section-title">支持的攻击类型检测</h2>
          <p className="section-sub">覆盖主流 Web 攻击场景</p>
        </div>
        <div className="attacks-grid">
          <div className="attack-card sql">
            <div className="attack-label">SQL 注入</div>
            <div className="attack-risk high">高危</div>
            <p>检测 UNION、SELECT、DROP 等恶意 SQL 语句注入行为</p>
          </div>
          <div className="attack-card xss">
            <div className="attack-label">XSS 攻击</div>
            <div className="attack-risk medium">中危</div>
            <p>识别 &lt;script&gt;、onerror、javascript: 等跨站脚本攻击特征</p>
          </div>
          <div className="attack-card scan">
            <div className="attack-label">扫描攻击</div>
            <div className="attack-risk low">低危</div>
            <p>发现对 /admin、/.env、/phpMyAdmin 等敏感路径的扫描行为</p>
          </div>
          <div className="attack-card normal">
            <div className="attack-label">正常请求</div>
            <div className="attack-risk safe">正常</div>
            <p>准确区分正常访问流量，降低误报率，保障业务连续性</p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="cta-section">
        <h2>立即开始安全分析</h2>
        <p>系统已内置示例数据，点击进入控制台即可体验完整功能</p>
        <button className="btn-primary large" onClick={() => navigate('/dashboard')}>
          进入控制台 →
        </button>
      </section>
    </div>
  );
};

export default Home;
