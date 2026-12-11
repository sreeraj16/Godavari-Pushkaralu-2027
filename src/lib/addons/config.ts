export const FAMILY_QR_V2 =
  import.meta.env.VITE_FAMILY_QR_V2 === 'true' ||
  (typeof __FAMILY_QR_V2__ !== 'undefined' && __FAMILY_QR_V2__);

export const FOLLOWUP_ENABLED =
  import.meta.env.VITE_FOLLOWUP_ENABLED === 'true' ||
  (typeof __FOLLOWUP_ENABLED__ !== 'undefined' && __FOLLOWUP_ENABLED__);

export const GPS_CROWD_ENABLED =
  import.meta.env.VITE_GPS_CROWD_ENABLED === 'true' ||
  (typeof __GPS_CROWD_ENABLED__ !== 'undefined' && __GPS_CROWD_ENABLED__);

export const I18N_V2 =
  import.meta.env.VITE_I18N_V2 === 'true' ||
  (typeof __I18N_V2__ !== 'undefined' && __I18N_V2__);

export const ADDON_LIMITS = {
  followupFirstDelayMinutes: Number(import.meta.env.VITE_FOLLOWUP_FIRST_DELAY_MINUTES || 60),
  followupIntervalMinutes: Number(import.meta.env.VITE_FOLLOWUP_INTERVAL_MINUTES || 60),
  followupMaxAttempts: Number(import.meta.env.VITE_FOLLOWUP_MAX_ATTEMPTS || 4),
  proximityThresholdMeters: Number(import.meta.env.VITE_PROXIMITY_THRESHOLD_METERS || 100),
  locationMaxAgeSeconds: Number(import.meta.env.VITE_LOCATION_MAX_AGE_SECONDS || 300),
  gpsMinAccuracyMeters: Number(import.meta.env.VITE_GPS_MIN_ACCURACY_METERS || 65),
  gpsUpdateIntervalSeconds: Number(import.meta.env.VITE_GPS_UPDATE_INTERVAL_SECONDS || 60),
  crowdKThreshold: Number(import.meta.env.VITE_CROWD_K_THRESHOLD || 5),
  locationRetentionHours: Number(import.meta.env.VITE_LOCATION_RETENTION_HOURS || 24),
  h3Resolution: Number(import.meta.env.VITE_H3_RESOLUTION || 9),
};
