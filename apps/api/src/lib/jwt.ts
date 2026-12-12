import jwt, { SignOptions } from 'jsonwebtoken';

export interface JwtPayloadData {
  sub: string;
  username: string;
  roleCode: string;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required in production.');
  }
  return secret || 'wms-mti-dev-secret-key';
}

export function signAuthToken(payload: JwtPayloadData): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '1d') as SignOptions['expiresIn'];
  return jwt.sign(payload, getJwtSecret(), { algorithm: 'HS256', expiresIn });
}

export function verifyAuthToken(token: string): JwtPayloadData {
  const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
  if (typeof decoded === 'string' || !decoded.sub) {
    throw new Error('Invalid token payload');
  }
  return decoded as unknown as JwtPayloadData;
}
