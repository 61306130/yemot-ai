/** @type {import('next').NextConfig} */
const nextConfig = {
  // כולל את קובץ מנגינת ההמתנה (assets/hold.wav) בפונקציות שמשתמשות בו, כדי שניתן לקרוא אותו בזמן ריצה ב-Vercel
  outputFileTracingIncludes: {
    '/api/yemot': ['assets/hold.wav', 'assets/hold2.wav'],
    '/api/news': ['assets/hold.wav', 'assets/hold2.wav'],
  },
};
export default nextConfig;
