import React from 'react';
import { BrowserRouter as Router, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import AppLayout from './components/AppLayout';
import Landing from './pages/Landing';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Detection from './pages/Detection';
import Analysis from './pages/Analysis';
import Reports from './pages/Reports';
import Alerts from './pages/Alerts';
import DataIntake from './pages/DataIntake';
import Models from './pages/Models';
import SecurityCheckup from './pages/SecurityCheckup';
import RiskScan from './pages/RiskScan';
import Quarantine from './pages/Quarantine';
import './index.css';

const PrivateRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  return token ? children : <Navigate to="/" replace />;
};

const LayoutWrapper = () => (
  <PrivateRoute>
    <AppLayout>
      <Outlet />
    </AppLayout>
  </PrivateRoute>
);

function App() {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#2563eb',
          borderRadius: 8,
          fontSize: 14,
          colorBgContainer: '#ffffff',
          colorBorder: '#e5e7eb',
        },
        components: {
          Menu: {
            itemSelectedBg: '#eff6ff',
            itemSelectedColor: '#2563eb',
            itemHoverBg: '#f9fafb',
          },
          Card: {
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          },
        },
      }}
    >
      <Router>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route element={<LayoutWrapper />}>
            <Route path="/home" element={<Home />} />
            <Route path="/data-intake" element={<DataIntake />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/detection" element={<Detection />} />
            <Route path="/analysis" element={<Analysis />} />
            <Route path="/models" element={<Models />} />
            <Route path="/checkup" element={<SecurityCheckup />} />
            <Route path="/scan" element={<RiskScan />} />
            <Route path="/quarantine" element={<Quarantine />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/reports" element={<Reports />} />
          </Route>
        </Routes>
      </Router>
    </ConfigProvider>
  );
}

export default App;
