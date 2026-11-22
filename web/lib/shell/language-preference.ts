export const languageCookie = 'reflow-language';

export const languageCookieOptions = {
  path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
  maxAge: 365 * 24 * 60 * 60,
} as const;
