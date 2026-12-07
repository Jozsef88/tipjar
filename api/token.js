import { createHash, timingSafeEqual } from 'node:crypto';
import EulerStreamApiClient from 'tiktok-live-api-sdk';

const creator = 'jozsefsido553';
const hash = (value) => createHash('sha256').update(value).digest();

export function createTokenHandler(env = process.env, issue = async (apiKey, accountId) => {
  const client = new EulerStreamApiClient({ apiKey });
  const result = await client.authentication.createJWT(accountId, {
    expireAfter: 60,
    websockets: { allowedCreators: [creator], maxWebSockets: 1 }
  });
  return result.data.token;
}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Csak POST kérés engedélyezett.' });
    }
    const secret = env.TIPJAR_ACCESS_KEY;
    const apiKey = env.EULER_API_KEY || env.EUILER_API;
    const accountId = Number(env.EULER_ACCOUNT_ID);
    if (!secret || secret.length < 32 || !apiKey || !Number.isSafeInteger(accountId) || accountId < 1) {
      console.error('Hiányzó vagy hibás szerveroldali konfiguráció.');
      return res.status(503).json({ error: 'Hiányzó vagy hibás szerveroldali konfiguráció.' });
    }
    const authorization = req.headers.authorization || '';
    const provided = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!provided || provided.length > 1024 || !timingSafeEqual(hash(provided), hash(secret))) {
      return res.status(401).json({ error: 'Hibás hozzáférési kulcs.' });
    }
    try {
      const token = await issue(apiKey, accountId);
      if (typeof token !== 'string' || !token) throw new Error('Az Euler válaszából hiányzik a token.');
      return res.status(200).json({ token, creator });
    } catch (error) {
      console.error('Az Euler tokenkérés sikertelen. HTTP állapot:', error?.response?.status || 'nem érhető el');
      return res.status(502).json({ error: 'Az Euler kapcsolat nem indítható. Ellenőrizd a szolgáltatást és a beállításokat.' });
    }
  };
}

export default createTokenHandler();
