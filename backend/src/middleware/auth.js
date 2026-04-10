/**
 * 配置接口认证中间件
 *
 * 用法：在 .env 中设置 CONFIG_AUTH_TOKEN=<your-secret-token>
 * 请求时在 Header 中携带: Authorization: Bearer <your-secret-token>
 *
 * 若未设置 CONFIG_AUTH_TOKEN，仅允许 localhost 访问（开发模式）。
 */

const LOCALHOST_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function configAuthMiddleware(req, res, next) {
  const token = process.env.CONFIG_AUTH_TOKEN;

  if (token) {
    // 生产模式：校验 Bearer token
    const authHeader = req.headers['authorization'] || '';
    const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (provided !== token) {
      return res.status(401).json({ error: 'Unauthorized: invalid or missing CONFIG_AUTH_TOKEN' });
    }
  } else {
    // 开发模式：仅允许 localhost
    const clientIp = req.ip || req.connection.remoteAddress || '';
    if (!LOCALHOST_IPS.has(clientIp)) {
      return res.status(403).json({
        error: 'Forbidden: set CONFIG_AUTH_TOKEN in .env to enable remote config updates'
      });
    }
  }

  next();
}

module.exports = { configAuthMiddleware };
