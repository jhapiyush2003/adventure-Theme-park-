export const HOME = { admin: '/admin', staff: '/staff', maintenance: '/maintenance', customer: '/dashboard' };
export const PANEL = { admin: 'Admin panel', staff: 'Staff dashboard', maintenance: 'Maintenance board' };
export const RIDE = { OPEN: ['Open', 'badge-ok'], CLOSED: ['Closed', 'badge-bad'], MAINTENANCE: ['Maintenance', 'badge-warn'] };
// "Today" at the park, not in UTC or on the viewer's device.
export const parkToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
