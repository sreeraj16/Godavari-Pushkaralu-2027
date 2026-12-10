import type { UserRole } from '@/types/sangam';

export const INTEL_ENABLED =
  import.meta.env.VITE_INTEL_ENABLED === 'true' ||
  (typeof __INTEL_ENABLED__ !== 'undefined' && __INTEL_ENABLED__);

export const CROWD_ENABLED =
  import.meta.env.VITE_CROWD_ENABLED === 'true' ||
  (typeof __CROWD_ENABLED__ !== 'undefined' && __CROWD_ENABLED__);

export const TRAFFIC_ENABLED =
  import.meta.env.VITE_TRAFFIC_ENABLED === 'true' ||
  (typeof __TRAFFIC_ENABLED__ !== 'undefined' && __TRAFFIC_ENABLED__);

export const AMBULANCE_ENABLED =
  import.meta.env.VITE_AMBULANCE_ENABLED === 'true' ||
  (typeof __AMBULANCE_ENABLED__ !== 'undefined' && __AMBULANCE_ENABLED__);

export const STAFF_ROLES: UserRole[] = [
  'volunteer',
  'helpdesk',
  'police',
  'admin',
  'medical_team',
  'traffic_officer',
  'control_room',
  'event_admin',
];

export const CONTROL_ROLES: UserRole[] = [
  'control_room',
  'police',
  'admin',
  'event_admin',
  'medical_team',
  'traffic_officer',
  'helpdesk',
];

export function isStaffRole(role?: UserRole): boolean {
  return Boolean(role && STAFF_ROLES.includes(role));
}

export function isControlRole(role?: UserRole): boolean {
  return Boolean(role && CONTROL_ROLES.includes(role));
}

export function canSeeMissingDetails(role?: UserRole): boolean {
  return Boolean(role && ['volunteer', 'helpdesk', 'police', 'admin', 'control_room', 'event_admin'].includes(role));
}
