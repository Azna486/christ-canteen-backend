// Checks the settings when the server starts. In production it refuses to
// start with unsafe or missing settings instead of failing later.
function checkConfig() {
  const env = process.env;
  const prod = env.NODE_ENV === 'production';
  const gateway = (env.PAYMENT_GATEWAY || 'UPI_QR').toUpperCase();
  const problems = [];
  const warnings = [];

  if (!env.DATABASE_URL) problems.push('DATABASE_URL is not set');
  if (!['UPI_QR', 'RAZORPAY', 'FAKE'].includes(gateway)) problems.push(`PAYMENT_GATEWAY "${gateway}" is not one of UPI_QR, RAZORPAY, FAKE`);

  if (prod) {
    if (gateway === 'FAKE') problems.push('PAYMENT_GATEWAY=FAKE is for development only');
    if (gateway === 'RAZORPAY') {
      for (const k of ['PAYMENT_KEY_ID', 'PAYMENT_KEY_SECRET', 'PAYMENT_WEBHOOK_SECRET']) if (!env[k]) problems.push(`${k} is required for Razorpay`);
      if ((env.PAYMENT_KEY_ID || '').startsWith('rzp_test_')) warnings.push('Razorpay TEST keys are being used in production');
    }
    if (/sslmode=disable/.test(env.DATABASE_URL || '')) warnings.push('Database connection is not using SSL');
    if ((env.EMAIL_MODE || 'console').toLowerCase() !== 'smtp') problems.push('EMAIL_MODE must be smtp in production (console mode prints login codes to the logs)');
    else for (const k of ['SMTP_HOST', 'EMAIL_FROM']) if (!env[k]) problems.push(`${k} is required to send login codes`);
    if (!env.OTP_SECRET || env.OTP_SECRET.length < 16) problems.push('OTP_SECRET must be set (a long random string)');
  } else {
    warnings.push(`Running in ${env.NODE_ENV || 'development'} mode: test login is ON`);
    if ((env.EMAIL_MODE || 'console').toLowerCase() === 'console') warnings.push('EMAIL_MODE=console: login codes are printed here instead of emailed');
  }

  warnings.forEach((w) => console.warn('⚠ ' + w));
  if (problems.length) {
    problems.forEach((p) => console.error('✖ ' + p));
    if (prod) throw new Error('Unsafe configuration, refusing to start. Fix the settings above in .env');
  }
  return { prod, gateway };
}

module.exports = { checkConfig };
