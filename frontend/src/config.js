/**
 * API 根路径。开发环境默认 /api，由 package.json 的 proxy 转发到后端，避免跨域导致 Network Error。
 * 生产部署若前后端不同源，构建前设置 REACT_APP_API_URL，例如 http://你的服务器:5000/api
 */
export const API_BASE = process.env.REACT_APP_API_URL || '/api';
