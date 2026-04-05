/**
 * 开发环境将 /api 转发到 Flask，避免 React 开发服务器直接处理 POST 出现 "Cannot POST /api/..."
 * 修改后需重启 npm start
 *
 * 若出现 "Error occurred while trying to proxy"：多半是后端未监听。
 * 在 backend 目录执行: python app.py
 * 或在本文件同级目录的 .env.development.local 中设置:
 *   REACT_APP_PROXY_TARGET=http://127.0.0.1:5000
 */
const { createProxyMiddleware } = require('http-proxy-middleware');

const target = process.env.REACT_APP_PROXY_TARGET || 'http://127.0.0.1:5000';

module.exports = function setupProxy(app) {
  app.use(
    '/api',
    createProxyMiddleware({
      target,
      changeOrigin: true,
      secure: false,
      onError(err, req, res) {
        // eslint-disable-next-line no-console
        console.error(
          '[setupProxy] 无法连接后端',
          target,
          '|',
          err.code || err.message,
          '| 请在「基于大数据…V4/backend」运行: python app.py'
        );
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              status: 'error',
              message: `开发代理无法连接 ${target}（后端是否已启动？）`,
              hint: '在 backend 目录执行: python app.py',
            })
          );
        }
      },
    })
  );
};
