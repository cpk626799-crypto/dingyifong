// Public site key only. Configure a separate widget for staging.
export const turnstileSiteKey = location.hostname === 'dingyifong.com' || location.hostname === 'www.dingyifong.com'
  ? '0x4AAAAAAHHpy12UMAXf4edg'
  : '';
export const invitationSignup = false;
